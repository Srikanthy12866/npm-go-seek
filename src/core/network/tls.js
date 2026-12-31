import { isIP } from "node:net";
import tls from "node:tls";
import { assertNonEmptyString, assertValidPort, assertValidTimeout } from "./validation.js";

/**
 * Parse a comma-separated TLS `subjectaltname` string into clean SAN entries.
 * @param {string | undefined} raw
 * @returns {string[]}
 */
function parseSubjectAltNames(raw) {
  if (!raw || typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Convert a Node.js `PeerCertificate` and TLS socket metadata into a clean JSON object.
 * @param {tls.PeerCertificate} cert
 * @param {{
 *   host: string,
 *   port: number,
 *   authorized?: boolean,
 *   authorizationError?: string | null,
 *   protocol?: string | null,
 *   cipher?: { name?: string, standardName?: string, version?: string } | null,
 *   nowMs?: number
 * }} meta
 */
export function normalizeTlsCertificate(cert, meta) {
  const nowMs = meta.nowMs ?? Date.now();
  const validFrom = cert?.valid_from ? new Date(cert.valid_from) : null;
  const validTo = cert?.valid_to ? new Date(cert.valid_to) : null;
  const validToMs = validTo && Number.isFinite(validTo.getTime()) ? validTo.getTime() : null;
  const daysRemaining = validToMs !== null
    ? Number(((validToMs - nowMs) / (24 * 60 * 60 * 1000)).toFixed(2))
    : null;

  return {
    host: meta.host,
    port: meta.port,
    subject: cert?.subject ?? {},
    issuer: cert?.issuer ?? {},
    subjectAltNames: parseSubjectAltNames(cert?.subjectaltname),
    validFrom: validFrom && Number.isFinite(validFrom.getTime()) ? validFrom.toISOString() : null,
    validTo: validTo && Number.isFinite(validTo.getTime()) ? validTo.toISOString() : null,
    daysRemaining,
    expired: validToMs !== null ? validToMs < nowMs : null,
    authorized: Boolean(meta.authorized),
    authorizationError: meta.authorizationError ?? null,
    protocol: meta.protocol ?? null,
    cipher: meta.cipher?.name ?? null,
    fingerprint256: cert?.fingerprint256 ?? null,
    serialNumber: cert?.serialNumber ?? null
  };
}

/**
 * Inspect the TLS/SSL certificate presented by a remote host and port using `node:tls`.
 * By default `rejectUnauthorized` is `false` so expired or self-signed certificates can
 * still be inspected (check `authorized` and `expired` in the returned object).
 *
 * @param {{
 *   host: string,
 *   port?: number,
 *   servername?: string,
 *   timeout?: number,
 *   rejectUnauthorized?: boolean
 * }} options
 */
export async function getTlsCertificate(options) {
  if (!options || typeof options !== "object") {
    assertNonEmptyString(undefined, "options.host");
  }

  const host = assertNonEmptyString(options.host, "host");
  const port = assertValidPort(options.port ?? 443);
  const timeoutMs = assertValidTimeout(options.timeout, 5000);
  const servername = options.servername !== undefined
    ? assertNonEmptyString(options.servername, "servername")
    : (isIP(host) === 0 ? host : undefined);
  const rejectUnauthorized = Boolean(options.rejectUnauthorized ?? false);

  return new Promise((resolve, reject) => {
    let settled = false;
    const socket = tls.connect({
      host,
      port,
      ...(servername !== undefined ? { servername } : {}),
      rejectUnauthorized
    });

    /** @param {() => void} action */
    const finish = (action) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.on("error", () => {});
      socket.destroy();
      action();
    };

    socket.setTimeout(timeoutMs);

    socket.once("secureConnect", () => {
      const cert = socket.getPeerCertificate(false);
      if (!cert || Object.keys(cert).length === 0) {
        finish(() => reject(new Error(`No TLS certificate returned by ${host}:${port}.`)));
        return;
      }

      const authErr = socket.authorizationError
        ? String(socket.authorizationError)
        : null;
      const result = normalizeTlsCertificate(cert, {
        host,
        port,
        authorized: socket.authorized,
        authorizationError: authErr,
        protocol: socket.getProtocol(),
        cipher: socket.getCipher()
      });
      finish(() => resolve(result));
    });

    socket.once("timeout", () => {
      finish(() => reject(new Error(`TLS handshake to ${host}:${port} timed out after ${timeoutMs}ms.`)));
    });

    socket.once("error", (error) => {
      finish(() => reject(error));
    });
  });
}
