import {
  collectSection,
  collectSnapshot,
  collectMetrics,
  getCapabilities
} from "./collector.js";
import { collectElevatedSnapshot, ELEVATED_SECTIONS } from "./elevated.js";
import { GoSeekMonitor } from "../monitoring/monitor.js";

export class GoSeek {
  #monitors = new Set();
  #elevatedCache = new Map();
  #disposed = false;

  #assertActive() {
    if (this.#disposed) throw new Error("This GoSeek instance has been disposed.");
  }

  async getSystemInfo() { this.#assertActive(); return collectSection("system"); }
  async getCpuInfo() { this.#assertActive(); return collectSection("cpu"); }
  async getMemoryInfo() { this.#assertActive(); return collectSection("memory"); }
  async getMotherboardInfo() { this.#assertActive(); return collectSection("motherboard"); }
  async getBiosInfo() { this.#assertActive(); return collectSection("bios"); }
  async getGpuInfo() { this.#assertActive(); return collectSection("gpu"); }
  async getDiskInfo() { this.#assertActive(); return collectSection("disks"); }
  async getNetworkInfo() { this.#assertActive(); return collectSection("network"); }
  async getUsbDevices() { this.#assertActive(); return collectSection("usb"); }
  async getPciDevices() { this.#assertActive(); return collectSection("pci"); }
  async getInstalledSoftware() { this.#assertActive(); return collectSection("software"); }

  /** @param {{ sections?: readonly string[] }} [options] */
  async getSnapshot(options) {
    this.#assertActive();
    return collectSnapshot(options);
  }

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
    this.#assertActive();
    const { cache = true, forceRefresh = false, sections = ELEVATED_SECTIONS } = options;
    const cacheKey = [...new Set(sections)].sort().join(",");

    if (cache && !forceRefresh && this.#elevatedCache.has(cacheKey)) {
      return this.#elevatedCache.get(cacheKey);
    }

    const result = await collectElevatedSnapshot(options);
    if (cache) this.#elevatedCache.set(cacheKey, result);
    return result;
  }

  clearElevatedCache() {
    this.#elevatedCache.clear();
  }

  async getMetrics() {
    this.#assertActive();
    return collectMetrics();
  }

  async getCapabilities() {
    this.#assertActive();
    return getCapabilities();
  }

  startMonitoring(options = {}) {
    this.#assertActive();
    const monitor = new GoSeekMonitor(options);
    this.#monitors.add(monitor);
    monitor.once("stopped", () => this.#monitors.delete(monitor));
    monitor.start();
    return monitor;
  }

  stopMonitoring() {
    for (const monitor of this.#monitors) monitor.stop();
    this.#monitors.clear();
  }

  dispose() {
    if (this.#disposed) return;
    this.stopMonitoring();
    this.#elevatedCache.clear();
    this.#disposed = true;
  }
}