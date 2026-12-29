import dns from "node:dns/promises";
import { asErrorInfo, createGoSeekError } from "../errors.js";
import { assertNonEmptyString, assertValidIp } from "./validation.js";

export const DNS_RECORD_TYPES = Object.freeze([
  "A",
  "AAAA",
  "MX",
  "TXT",
  "NS",
  "CNAME",
  "SOA",
  "SRV"
]);

/**
 * Perform a standard OS DNS lookup for a hostname.
 * @param {string} hostname
 * @param {{ family?: 0 | 4 | 6, all?: boolean }} [options]
 */
export async function lookupDns(hostname, options = {}) {
  const target = assertNonEmptyString(hostname, "hostname");
  const { family = 0, all = true } = options;

  if (family !== 0 && family !== 4 && family !== 6) {
    throw createGoSeekError("Expected DNS lookup family to be 0, 4, or 6.", {
      code: "INVALID_INPUT"
    });
  }

  if (all) {
    const records = await dns.lookup(target, { family, all: true });
    return {
      hostname: target,
      addresses: records.map((r) => ({
        address: r.address,
        family: r.family === 6 ? "IPv6" : "IPv4"
      }))
    };
  }

  const record = await dns.lookup(target, { family, all: false });
  return {
    hostname: target,
    addresses: [{
      address: record.address,
      family: record.family === 6 ? "IPv6" : "IPv4"
    }]
  };
}

/** @type {Record<string, (host: string) => Promise<unknown>>} */
const recordResolvers = {
  A: (host) => dns.resolve4(host),
  AAAA: (host) => dns.resolve6(host),
  MX: (host) => dns.resolveMx(host),
  TXT: (host) => dns.resolveTxt(host),
  NS: (host) => dns.resolveNs(host),
  CNAME: (host) => dns.resolveCname(host),
  SOA: (host) => dns.resolveSoa(host),
  SRV: (host) => dns.resolveSrv(host)
};

/**
 * Resolve DNS records (A, AAAA, MX, TXT, NS, CNAME, SOA, SRV) for a domain.
 * Each record type is isolated in an `{ available, data | error }` envelope.
 * @param {string} hostname
 * @param {{ types?: readonly string[] }} [options]
 */
export async function getDnsRecords(hostname, options = {}) {
  const target = assertNonEmptyString(hostname, "hostname");
  if (options.types !== undefined && !Array.isArray(options.types)) {
    throw createGoSeekError("Expected types to be an array of DNS record types.", {
      code: "INVALID_INPUT"
    });
  }
  const requested = options.types ? [...new Set(options.types.map((t) => String(t).toUpperCase()))] : [...DNS_RECORD_TYPES];

  if (requested.length === 0) {
    throw createGoSeekError("Expected at least one DNS record type.", {
      code: "INVALID_INPUT"
    });
  }

  for (const type of requested) {
    if (!recordResolvers[type]) {
      throw createGoSeekError(
        `Unsupported DNS record type "${type}". Supported: ${DNS_RECORD_TYPES.join(", ")}.`,
        { code: "INVALID_INPUT" }
      );
    }
  }

  const settled = await Promise.allSettled(requested.map((type) => recordResolvers[type](target)));
  /** @type {Record<string, { available: boolean, data?: unknown, error?: string }>} */
  const records = {};

  requested.forEach((type, index) => {
    const result = settled[index];
    records[type] = result.status === "fulfilled"
      ? { available: true, data: result.value }
      : asErrorInfo(result.reason);
  });

  return {
    hostname: target,
    records,
    metadata: { collectedAt: new Date().toISOString() }
  };
}

/**
 * Perform a reverse DNS (PTR) lookup for an IPv4 or IPv6 address.
 * @param {string} ip
 */
export async function reverseDnsLookup(ip) {
  const { ip: validIp, version } = assertValidIp(ip);
  const hostnames = await dns.reverse(validIp);
  return {
    ip: validIp,
    family: version === 6 ? "IPv6" : "IPv4",
    hostnames
  };
}

/**
 * Return configured DNS server IP addresses from Node's DNS resolver.
 * @returns {string[]}
 */
export function getDnsServers() {
  return dns.getServers();
}
