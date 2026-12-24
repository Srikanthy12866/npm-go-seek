import { isIP } from "node:net";
import { createGoSeekError } from "../errors.js";

/**
 * Validate a non-empty string input.
 * @param {unknown} value
 * @param {string} name
 * @returns {string}
 */
export function assertNonEmptyString(value, name) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw createGoSeekError(`Expected ${name} to be a non-empty string.`, {
      code: "INVALID_INPUT"
    });
  }
  return value.trim();
}

/**
 * Validate a TCP/UDP port number (1-65535).
 * @param {unknown} port
 * @returns {number}
 */
export function assertValidPort(port) {
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw createGoSeekError("Expected port to be an integer between 1 and 65535.", {
      code: "INVALID_INPUT"
    });
  }
  return port;
}

/**
 * Validate a timeout in milliseconds (>= 100ms).
 * @param {unknown} timeout
 * @param {number} [fallback]
 * @returns {number}
 */
export function assertValidTimeout(timeout, fallback = 5000) {
  if (timeout === undefined) return fallback;
  if (typeof timeout !== "number" || !Number.isFinite(timeout) || timeout < 100) {
    throw createGoSeekError("Expected timeout to be a finite number of at least 100ms.", {
      code: "INVALID_INPUT"
    });
  }
  return timeout;
}

/**
 * Validate an IPv4 or IPv6 address string.
 * @param {unknown} ip
 * @returns {{ ip: string, version: 4 | 6 }}
 */
export function assertValidIp(ip) {
  const trimmed = assertNonEmptyString(ip, "ip");
  const version = isIP(trimmed);
  if (version !== 4 && version !== 6) {
    throw createGoSeekError(`Invalid IP address: ${trimmed}`, {
      code: "INVALID_INPUT"
    });
  }
  return { ip: trimmed, version };
}

/**
 * Validate an HTTP/HTTPS URL string.
 * @param {unknown} value
 * @param {readonly string[]} [allowedProtocols]
 * @returns {URL}
 */
export function assertValidUrl(value, allowedProtocols = ["http:", "https:"]) {
  const raw = assertNonEmptyString(value, "url");
  /** @type {URL} */
  let parsed;
  try {
    parsed = new URL(raw);
  } catch (error) {
    throw createGoSeekError(`Invalid URL: ${raw}`, {
      code: "INVALID_INPUT",
      cause: error
    });
  }
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw createGoSeekError(
      `Unsupported URL protocol "${parsed.protocol}". Expected one of: ${allowedProtocols.join(", ")}.`,
      { code: "INVALID_INPUT" }
    );
  }
  return parsed;
}
