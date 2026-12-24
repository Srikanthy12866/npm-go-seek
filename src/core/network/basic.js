import os from "node:os";
import { createGoSeekError } from "../errors.js";

/**
 * @typedef {{
 *   interface: string,
 *   mac: string,
 *   address: string,
 *   family: "IPv4" | "IPv6",
 *   netmask: string,
 *   cidr: string | null,
 *   internal: boolean,
 *   scopeid: number | null
 * }} IpAddressEntry
 */

/**
 * Normalize a Node.js NetworkInterfaceInfo entry into a consistent IP address record.
 * @param {string} interfaceName
 * @param {os.NetworkInterfaceInfo} entry
 * @returns {IpAddressEntry}
 */
function normalizeAddressEntry(interfaceName, entry) {
  const family = entry.family === "IPv6" ? "IPv6" : "IPv4";
  return {
    interface: interfaceName,
    mac: entry.mac ?? "",
    address: entry.address,
    family,
    netmask: entry.netmask ?? "",
    cidr: entry.cidr ?? null,
    internal: Boolean(entry.internal),
    scopeid: family === "IPv6" && "scopeid" in entry && typeof entry.scopeid === "number"
      ? entry.scopeid
      : null
  };
}

/**
 * Return Section 1 basic system & network interface information (no admin permissions required).
 */
export function getBasicNetworkInfo() {
  const rawInterfaces = os.networkInterfaces();
  const interfaces = [];

  for (const [name, entries] of Object.entries(rawInterfaces)) {
    if (!entries || entries.length === 0) continue;
    const addresses = entries.map((entry) => normalizeAddressEntry(name, entry));
    const ipv4 = addresses.filter((a) => a.family === "IPv4");
    const ipv6 = addresses.filter((a) => a.family === "IPv6");
    const first = addresses[0];

    interfaces.push({
      name,
      mac: first?.mac ?? "",
      internal: addresses.every((a) => a.internal),
      ipv4,
      ipv6,
      addresses
    });
  }

  return {
    hostname: os.hostname(),
    os: {
      platform: os.platform(),
      type: os.type(),
      release: os.release(),
      version: typeof os.version === "function" ? os.version() : ""
    },
    arch: os.arch(),
    runtime: process.versions?.electron ? "electron" : "node",
    interfaces
  };
}

/**
 * Return Section 2 detailed IPv4 & IPv6 address records with subnet mask, CIDR, family,
 * internal flag, MAC address, interface name, and IPv6 scope ID.
 * @param {{
 *   family?: "IPv4" | "IPv6" | "all",
 *   includeInternal?: boolean,
 *   interfaceName?: string
 * }} [options]
 */
export function getIpAddresses(options = {}) {
  const { family = "all", includeInternal = true, interfaceName } = options;

  if (family !== "all" && family !== "IPv4" && family !== "IPv6") {
    throw createGoSeekError('Expected family to be "IPv4", "IPv6", or "all".', {
      code: "INVALID_INPUT"
    });
  }
  if (interfaceName !== undefined && (typeof interfaceName !== "string" || !interfaceName.trim())) {
    throw createGoSeekError("Expected interfaceName to be a non-empty string.", {
      code: "INVALID_INPUT"
    });
  }

  const rawInterfaces = os.networkInterfaces();
  /** @type {IpAddressEntry[]} */
  const all = [];

  for (const [name, entries] of Object.entries(rawInterfaces)) {
    if (!entries || entries.length === 0) continue;
    if (interfaceName && name !== interfaceName.trim()) continue;

    for (const entry of entries) {
      const normalized = normalizeAddressEntry(name, entry);
      if (!includeInternal && normalized.internal) continue;
      if (family !== "all" && normalized.family !== family) continue;
      all.push(normalized);
    }
  }

  return {
    ipv4: all.filter((item) => item.family === "IPv4"),
    ipv6: all.filter((item) => item.family === "IPv6"),
    all
  };
}
