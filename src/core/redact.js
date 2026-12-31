/**
 * @typedef {{
 *   replacement?: string,
 *   hash?: boolean,
 *   fields?: readonly string[],
 *   redactIps?: boolean,
 *   redactMacs?: boolean,
 *   redactSerials?: boolean,
 *   redactHostnames?: boolean,
 *   redactUsers?: boolean
 * }} RedactOptions
 */

const SERIAL_KEYS = new Set([
  "serial",
  "serialnum",
  "serialnumber",
  "uuid",
  "assettag",
  "processorid",
  "productserial",
  "productuuid",
  "boardserial",
  "boardassettag",
  "fingerprint256"
]);

const MAC_KEYS = new Set(["mac", "macaddress"]);

const IP_KEYS = new Set([
  "ip",
  "ip4",
  "ip6",
  "ipv4",
  "ipv6",
  "address",
  "addresses",
  "localaddress",
  "remoteaddress",
  "gateway",
  "cidr"
]);

const HOSTNAME_KEYS = new Set(["host", "hostname", "fqdn", "csname"]);

const USER_KEYS = new Set(["user", "username"]);

/**
 * Deterministic pure-JS FNV-1a 64-bit hex hash (zero dependencies, browser-safe).
 * @param {string} input
 * @returns {string}
 */
function fnv1a64Hex(input) {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < input.length; i++) {
    hash ^= BigInt(input.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

/**
 * Build the replacement string for a redacted value.
 * @param {string} value
 * @param {string} replacement
 * @param {boolean} hash
 * @returns {string}
 */
function formatRedacted(value, replacement, hash) {
  if (hash) {
    const digest = fnv1a64Hex(value);
    if (replacement.startsWith("[") && replacement.endsWith("]")) {
      return `${replacement.slice(0, -1)}:${digest}]`;
    }
    return `${replacement}:${digest}`;
  }
  return replacement;
}

/**
 * Determine whether an object key should be redacted under the active options.
 * @param {string} key
 * @param {{
 *   customFields: Set<string>,
 *   redactIps: boolean,
 *   redactMacs: boolean,
 *   redactSerials: boolean,
 *   redactHostnames: boolean,
 *   redactUsers: boolean
 * }} cfg
 * @returns {boolean}
 */
function shouldRedactKey(key, cfg) {
  const normalized = key.toLowerCase().replaceAll("_", "");
  if (cfg.customFields.has(key.toLowerCase()) || cfg.customFields.has(normalized)) return true;
  if (cfg.redactSerials && SERIAL_KEYS.has(normalized)) return true;
  if (cfg.redactMacs && MAC_KEYS.has(normalized)) return true;
  if (cfg.redactIps && IP_KEYS.has(normalized)) return true;
  if (cfg.redactHostnames && HOSTNAME_KEYS.has(normalized)) return true;
  if (cfg.redactUsers && USER_KEYS.has(normalized)) return true;
  return false;
}

/**
 * Deep-clone a snapshot or plain object while masking or hashing sensitive identifiers
 * (serial numbers, MAC addresses, IP addresses, hostnames, UUIDs, usernames, and custom fields).
 * Pure JS — works identically in Node.js, Electron, and browsers without mutating the input.
 *
 * @template T
 * @param {T} value
 * @param {RedactOptions} [options]
 * @returns {T}
 */
export function redactSnapshot(value, options = {}) {
  const replacement = typeof options.replacement === "string" && options.replacement.length > 0
    ? options.replacement
    : "[REDACTED]";
  const hash = Boolean(options.hash);
  const customFields = new Set(
    Array.isArray(options.fields) ? options.fields.map((f) => String(f).toLowerCase()) : []
  );
  const cfg = {
    customFields,
    redactIps: options.redactIps ?? true,
    redactMacs: options.redactMacs ?? true,
    redactSerials: options.redactSerials ?? true,
    redactHostnames: options.redactHostnames ?? true,
    redactUsers: options.redactUsers ?? true
  };

  /** @type {WeakSet<object>} */
  const seen = new WeakSet();

  /**
   * @param {unknown} node
   * @param {string | null} key
   * @returns {unknown}
   */
  function visit(node, key) {
    if (node === null || node === undefined) return node;

    if (typeof node === "string") {
      if (key !== null && node.trim().length > 0 && shouldRedactKey(key, cfg)) {
        return formatRedacted(node, replacement, hash);
      }
      return node;
    }

    if (typeof node !== "object") return node;

    if (seen.has(node)) {
      return "[Circular]";
    }
    seen.add(node);

    try {
      if (Array.isArray(node)) {
        const shouldRedactStrings = key !== null && shouldRedactKey(key, cfg);
        return node.map((item) => {
          if (typeof item === "string" && shouldRedactStrings && item.trim().length > 0) {
            return formatRedacted(item, replacement, hash);
          }
          return visit(item, null);
        });
      }

      if (node instanceof Date) {
        return node.toISOString();
      }

      /** @type {Record<string, unknown>} */
      const out = {};
      const redactEnvelopeData = key !== null && shouldRedactKey(key, cfg) && "available" in node;
      for (const [entryKey, entryVal] of Object.entries(node)) {
        if (redactEnvelopeData && entryKey === "data" && typeof entryVal === "string" && entryVal.trim().length > 0) {
          out[entryKey] = formatRedacted(entryVal, replacement, hash);
        } else {
          out[entryKey] = visit(entryVal, entryKey);
        }
      }
      return out;
    } finally {
      seen.delete(node);
    }
  }

  return /** @type {T} */ (visit(value, null));
}
