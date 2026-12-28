import { createConnection } from "node:net";
import { performance } from "node:perf_hooks";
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
