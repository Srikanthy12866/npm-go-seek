import { createConnection } from "node:net";
import { performance } from "node:perf_hooks";
import { createGoSeekError } from "../errors.js";
import {
  assertNonEmptyString,
  assertValidPort,
  assertValidTimeout,
  assertValidUrl
} from "./validation.js";

/**
 * Test TCP connectivity to a remote host and port with timeout and latency measurement.
 * @param {{ host: string, port: number, timeout?: number }} options
 */
export async function checkTcpConnectivity(options) {
  if (!options || typeof options !== "object") {
    return assertNonEmptyString(undefined, "options.host"), /** @type {never} */ (undefined);
  }

  const host = assertNonEmptyString(options.host, "host");
  const port = assertValidPort(options.port);
  const timeoutMs = assertValidTimeout(options.timeout, 5000);

  const startedAt = performance.now();

  return new Promise((resolve) => {
    let settled = false;
    const socket = createConnection({ host, port });

    /** @param {{ connected: boolean, status: "reachable" | "timeout" | "unreachable", error?: string }} outcome */
    function finish(outcome) {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.on("error", () => {});
      socket.destroy();
      const latencyMs = Number((performance.now() - startedAt).toFixed(2));
      resolve({
        host,
        port,
        protocol: "tcp",
        connected: outcome.connected,
        status: outcome.status,
        latencyMs,
        timeoutMs,
        ...(outcome.error ? { error: outcome.error } : {})
      });
    }

    socket.setTimeout(timeoutMs);

    socket.once("connect", () => {
      finish({ connected: true, status: "reachable" });
    });

    socket.once("timeout", () => {
      finish({
        connected: false,
        status: "timeout",
        error: `TCP connection to ${host}:${port} timed out after ${timeoutMs}ms.`
      });
    });

    socket.once("error", (error) => {
      finish({
        connected: false,
        status: "unreachable",
        error: error.message
      });
    });
  });
}

/**
 * Check whether a remote TCP port is accessible.
 * @param {string} host
 * @param {number} port
 * @param {{ timeout?: number }} [options]
 */
export async function checkPortAccessibility(host, port, options = {}) {
  const result = await checkTcpConnectivity({ host, port, timeout: options.timeout });
  return {
    host: result.host,
    port: result.port,
    accessible: result.connected,
    status: result.status,
    latencyMs: result.latencyMs,
    timeoutMs: result.timeoutMs,
    ...(result.error ? { error: result.error } : {})
  };
}

/**
 * Test HTTP or HTTPS connectivity to a URL with timeout, status code, and latency measurement.
 * @param {{
 *   url: string,
 *   method?: string,
 *   timeout?: number,
 *   headers?: Record<string, string>
 * }} options
 */
export async function checkHttpConnectivity(options) {
  const parsed = assertValidUrl(options?.url, ["http:", "https:"]);
  const method = assertNonEmptyString(options?.method ?? "HEAD", "method").toUpperCase();
  const timeoutMs = assertValidTimeout(options?.timeout, 5000);
  const protocol = parsed.protocol === "https:" ? "https" : "http";

  const startedAt = performance.now();

  try {
    const response = await fetch(parsed, {
      method,
      headers: options?.headers,
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs)
    });
    const latencyMs = Number((performance.now() - startedAt).toFixed(2));
    await response.body?.cancel().catch(() => {});
    return {
      url: parsed.toString(),
      protocol,
      connected: true,
      ok: response.ok,
      status: "reachable",
      statusCode: response.status,
      statusText: response.statusText,
      latencyMs,
      timeoutMs
    };
  } catch (error) {
    const latencyMs = Number((performance.now() - startedAt).toFixed(2));
    const isTimeout =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    return {
      url: parsed.toString(),
      protocol,
      connected: false,
      ok: false,
      status: isTimeout ? "timeout" : "unreachable",
      statusCode: null,
      statusText: "",
      latencyMs,
      timeoutMs,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

/**
 * Test HTTPS connectivity specifically (enforces `https:` protocol).
 * @param {{
 *   url: string,
 *   method?: string,
 *   timeout?: number,
 *   headers?: Record<string, string>
 * }} options
 */
export async function checkHttpsConnectivity(options) {
  assertValidUrl(options?.url, ["https:"]);
  return checkHttpConnectivity(options);
}

/**
 * Run multiple TCP connectivity probes and compute latency statistics
 * (`minMs`, `maxMs`, `avgMs`, `jitterMs`, and `lossPercent`).
 * @param {{
 *   host: string,
 *   port: number,
 *   count?: number,
 *   timeout?: number,
 *   intervalMs?: number
 * }} options
 */
export async function measureTcpLatency(options) {
  const host = assertNonEmptyString(options?.host, "host");
  const port = assertValidPort(options?.port);
  const timeoutMs = assertValidTimeout(options?.timeout, 3000);
  const count = options?.count ?? 5;
  const intervalMs = options?.intervalMs ?? 100;

  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 100) {
    throw createGoSeekError("Expected count to be an integer between 1 and 100.", {
      code: "INVALID_INPUT"
    });
  }
  if (typeof intervalMs !== "number" || !Number.isFinite(intervalMs) || intervalMs < 0) {
    throw createGoSeekError("Expected intervalMs to be a non-negative finite number.", {
      code: "INVALID_INPUT"
    });
  }

  const samples = [];
  /** @type {number[]} */
  const rtts = [];

  for (let i = 0; i < count; i++) {
    const res = await checkTcpConnectivity({ host, port, timeout: timeoutMs });
    samples.push(res);
    if (res.connected) rtts.push(res.latencyMs);
    if (intervalMs > 0 && i < count - 1) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  const succeeded = rtts.length;
  const failed = count - succeeded;
  const lossPercent = Number(((failed / count) * 100).toFixed(2));
  const minMs = succeeded > 0 ? Math.min(...rtts) : null;
  const maxMs = succeeded > 0 ? Math.max(...rtts) : null;
  const avgMs = succeeded > 0
    ? Number((rtts.reduce((sum, v) => sum + v, 0) / succeeded).toFixed(2))
    : null;

  let jitterMs = null;
  if (rtts.length >= 2) {
    let diffSum = 0;
    for (let i = 1; i < rtts.length; i++) {
      diffSum += Math.abs(rtts[i] - rtts[i - 1]);
    }
    jitterMs = Number((diffSum / (rtts.length - 1)).toFixed(2));
  } else if (rtts.length === 1) {
    jitterMs = 0;
  }

  return {
    host,
    port,
    count,
    succeeded,
    failed,
    lossPercent,
    minMs,
    maxMs,
    avgMs,
    jitterMs,
    samples
  };
}
