import {
  collectSection,
  collectSnapshot,
  collectMetrics,
  getCapabilities
} from "./collector.js";
import { GoSeekMonitor } from "../monitoring/monitor.js";

export class GoSeek {
  #monitors = new Set();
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

  async getSnapshot(options) {
    this.#assertActive();
    return collectSnapshot(options);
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
    this.#disposed = true;
  }
}