import {
  collectSection,
  collectSnapshot,
  collectMetrics,
  getCapabilities,
  getTopProcesses
} from "./collector.js";
import { redactSnapshot } from "./redact.js";
import { collectElevatedSnapshot, ELEVATED_SECTIONS } from "./elevated.js";

const defaultDeps = { collectElevatedSnapshot };
let deps = { ...defaultDeps };

/**
 * Override internal GoSeek dependencies in unit tests.
 * @internal
 * @param {Partial<typeof defaultDeps>} [overrides]
 */
export function setGoSeekDepsForTesting(overrides) {
  deps = overrides ? { ...defaultDeps, ...overrides } : { ...defaultDeps };
}
import { createGoSeekMonitor } from "../monitoring/monitor.js";
import {
  getBasicNetworkInfo,
  getIpAddresses,
  lookupDns,
  getDnsRecords,
  reverseDnsLookup,
  getDnsServers,
  checkTcpConnectivity,
  checkPortAccessibility,
  checkHttpConnectivity,
  checkHttpsConnectivity,
  measureTcpLatency,
  getTlsCertificate,
  getPublicIp,
  getPublicNetworkInfo,
  getDefaultGateway,
  getRoutingTable,
  getDnsConfig,
  getWifiInfo,
  getLinkSpeeds,
  getNetworkAdapters,
  getActiveConnections,
  getListeningPorts,
  getFirewallRules,
  getProxyConfig,
  getVpnInterfaces,
  getAdvancedNetworkInfo
} from "./network/index.js";

/**
 * Create a function-based Go-Seek host information client.
 */
export function createGoSeek() {
  /** @type {Set<ReturnType<typeof createGoSeekMonitor>>} */
  const monitors = new Set();
  /** @type {Map<string, Awaited<ReturnType<typeof collectElevatedSnapshot>>>} */
  const elevatedCache = new Map();
  let disposed = false;

  function assertActive() {
    if (disposed) throw new Error("This GoSeek instance has been disposed.");
  }

  function stopMonitoring() {
    for (const monitor of monitors) monitor.stop();
    monitors.clear();
  }

  function dispose() {
    if (disposed) return;
    stopMonitoring();
    elevatedCache.clear();
    disposed = true;
  }

  return {
    async getSystemInfo() { assertActive(); return collectSection("system"); },
    async getCpuInfo() { assertActive(); return collectSection("cpu"); },
    async getMemoryInfo() { assertActive(); return collectSection("memory"); },
    async getMotherboardInfo() { assertActive(); return collectSection("motherboard"); },
    async getBiosInfo() { assertActive(); return collectSection("bios"); },
    async getGpuInfo() { assertActive(); return collectSection("gpu"); },
    async getDiskInfo() { assertActive(); return collectSection("disks"); },
    async getNetworkInfo() { assertActive(); return collectSection("network"); },
    async getUsbDevices() { assertActive(); return collectSection("usb"); },
    async getPciDevices() { assertActive(); return collectSection("pci"); },
    async getInstalledSoftware() { assertActive(); return collectSection("software"); },
    async getBatteryInfo() { assertActive(); return collectSection("battery"); },
    async getEnvironmentInfo() { assertActive(); return collectSection("environment"); },
    async getProcesses() { assertActive(); return collectSection("processes"); },
    /** @param {Parameters<typeof getTopProcesses>[0]} [options] */
    async getTopProcesses(options) { assertActive(); return getTopProcesses(options); },
    /**
     * @template T
     * @param {T} value
     * @param {Parameters<typeof redactSnapshot>[1]} [options]
     * @returns {T}
     */
    redactSnapshot(value, options) { assertActive(); return redactSnapshot(value, options); },

    // Network Information APIs (Issue #1: Basic, IPv4/IPv6, DNS, Connectivity, Public, Advanced)
    getBasicNetworkInfo() { assertActive(); return getBasicNetworkInfo(); },
    /** @param {Parameters<typeof getIpAddresses>[0]} [options] */
    getIpAddresses(options) { assertActive(); return getIpAddresses(options); },
    /**
     * @param {string} hostname
     * @param {Parameters<typeof lookupDns>[1]} [options]
     */
    async lookupDns(hostname, options) { assertActive(); return lookupDns(hostname, options); },
    /**
     * @param {string} hostname
     * @param {Parameters<typeof getDnsRecords>[1]} [options]
     */
    async getDnsRecords(hostname, options) { assertActive(); return getDnsRecords(hostname, options); },
    /** @param {string} ip */
    async reverseDnsLookup(ip) { assertActive(); return reverseDnsLookup(ip); },
    getDnsServers() { assertActive(); return getDnsServers(); },
    /** @param {Parameters<typeof checkTcpConnectivity>[0]} options */
    async checkTcpConnectivity(options) { assertActive(); return checkTcpConnectivity(options); },
    /**
     * @param {string} host
     * @param {number} port
     * @param {Parameters<typeof checkPortAccessibility>[2]} [options]
     */
    async checkPortAccessibility(host, port, options) {
      assertActive();
      return checkPortAccessibility(host, port, options);
    },
    /** @param {Parameters<typeof checkHttpConnectivity>[0]} options */
    async checkHttpConnectivity(options) { assertActive(); return checkHttpConnectivity(options); },
    /** @param {Parameters<typeof checkHttpsConnectivity>[0]} options */
    async checkHttpsConnectivity(options) { assertActive(); return checkHttpsConnectivity(options); },
    /** @param {Parameters<typeof measureTcpLatency>[0]} options */
    async measureTcpLatency(options) { assertActive(); return measureTcpLatency(options); },
    /** @param {Parameters<typeof getTlsCertificate>[0]} options */
    async getTlsCertificate(options) { assertActive(); return getTlsCertificate(options); },
    /** @param {Parameters<typeof getPublicIp>[0]} [options] */
    async getPublicIp(options) { assertActive(); return getPublicIp(options); },
    /** @param {Parameters<typeof getPublicNetworkInfo>[0]} [options] */
    async getPublicNetworkInfo(options) { assertActive(); return getPublicNetworkInfo(options); },
    async getDefaultGateway() { assertActive(); return getDefaultGateway(); },
    async getRoutingTable() { assertActive(); return getRoutingTable(); },
    async getDnsConfig() { assertActive(); return getDnsConfig(); },
    async getWifiInfo() { assertActive(); return getWifiInfo(); },
    async getLinkSpeeds() { assertActive(); return getLinkSpeeds(); },
    async getNetworkAdapters() { assertActive(); return getNetworkAdapters(); },
    async getActiveConnections() { assertActive(); return getActiveConnections(); },
    async getListeningPorts() { assertActive(); return getListeningPorts(); },
    async getFirewallRules() { assertActive(); return getFirewallRules(); },
    async getProxyConfig() { assertActive(); return getProxyConfig(); },
    async getVpnInterfaces() { assertActive(); return getVpnInterfaces(); },
    /** @param {Parameters<typeof getAdvancedNetworkInfo>[0]} [options] */
    async getAdvancedNetworkInfo(options) { assertActive(); return getAdvancedNetworkInfo(options); },

    /** @param {{ sections?: readonly string[], redact?: boolean | import("./redact.js").RedactOptions }} [options] */
    async getSnapshot(options) {
      assertActive();
      return collectSnapshot(options);
    },

    /**
     * Opt-in one-time elevated snapshot using the OS's native permission prompt.
     * Caches results in memory by requested section set unless `cache: false`.
     * @param {{
     *   sections?: readonly string[],
     *   confirm?: () => boolean | Promise<boolean>,
     *   reason?: string,
     *   timeout?: number,
     *   cache?: boolean,
     *   forceRefresh?: boolean
     * }} [options]
     */
    async getElevatedSnapshot(options = {}) {
      assertActive();
      const { cache = true, forceRefresh = false, sections = ELEVATED_SECTIONS } = options;
      const cacheKey = [...new Set(sections)].sort().join(",");

      if (cache && !forceRefresh && elevatedCache.has(cacheKey)) {
        return elevatedCache.get(cacheKey);
      }

      const result = await deps.collectElevatedSnapshot(options);
      if (cache) elevatedCache.set(cacheKey, result);
      return result;
    },

    clearElevatedCache() {
      elevatedCache.clear();
    },

    async getMetrics() {
      assertActive();
      return collectMetrics();
    },

    async getCapabilities() {
      assertActive();
      return getCapabilities();
    },

    /** @param {Parameters<typeof createGoSeekMonitor>[0]} [options] */
    startMonitoring(options = {}) {
      assertActive();
      const monitor = createGoSeekMonitor(options);
      monitors.add(monitor);
      monitor.on("started", () => {
        if (!disposed) monitors.add(monitor);
      });
      monitor.on("stopped", () => monitors.delete(monitor));
      monitor.start();
      return monitor;
    },

    stopMonitoring,
    dispose
  };
}

/**
 * Function-based factory alias for createGoSeek.
 * Works both with and without `new`.
 */
export function GoSeek() {
  return createGoSeek();
}