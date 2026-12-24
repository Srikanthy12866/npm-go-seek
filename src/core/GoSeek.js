import {
  collectSection,
  collectSnapshot,
  collectMetrics,
  getCapabilities
} from "./collector.js";
import { collectElevatedSnapshot, ELEVATED_SECTIONS } from "./elevated.js";
import { createGoSeekMonitor } from "../monitoring/monitor.js";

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

    /** @param {{ sections?: readonly string[] }} [options] */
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

      const result = await collectElevatedSnapshot(options);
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

    /** @param {{ interval?: number }} [options] */
    startMonitoring(options = {}) {
      assertActive();
      const monitor = createGoSeekMonitor(options);
      monitors.add(monitor);
      monitor.once("stopped", () => monitors.delete(monitor));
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