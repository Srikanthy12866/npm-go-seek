import { asErrorInfo } from "./errors.js";
import {
  getCpuLoadFromOs,
  getCpuSpeedFromOs,
  getNativeProvider,
  parseDpkgStatus
} from "./native/index.js";

export { parseDpkgStatus };

const native = getNativeProvider();

/** @type {Record<string, () => Promise<unknown>>} */
const collectors = {
  system: () => native.getSystemInfo(),
  cpu: () => native.getCpuInfo(),
  memory: () => native.getMemoryInfo(),
  motherboard: () => native.getMotherboardInfo(),
  bios: () => native.getBiosInfo(),
  gpu: () => native.getGpuInfo(),
  disks: () => native.getDiskInfo(),
  network: () => native.getNetworkInfo(),
  usb: () => native.getUsbDevices(),
  pci: () => native.getPciDevices()
};

/** @type {Record<string, () => Promise<unknown>>} */
const optionalCollectors = {
  software: () => native.getInstalledSoftware()
};

export const AVAILABLE_SECTIONS = Object.freeze(Object.keys(collectors));
export const OPTIONAL_SECTIONS = Object.freeze(Object.keys(optionalCollectors));

/** @param {string} name */
export async function collectSection(name) {
  const collector = collectors[name] ?? optionalCollectors[name];
  if (!collector) throw new TypeError(`Unknown Go-Seek section: ${name}`);
  return collector();
}

/** @param {{ sections?: readonly string[] }} [options] */
export async function collectSnapshot({ sections = AVAILABLE_SECTIONS } = {}) {
  const selected = [...new Set(sections)];
  const results = await Promise.allSettled(selected.map(collectSection));
  /** @type {Record<string, unknown>} */
  const snapshot = {};

  selected.forEach((name, index) => {
    const result = results[index];
    snapshot[name] = result.status === "fulfilled"
      ? { available: true, data: result.value }
      : asErrorInfo(result.reason);
  });

  return {
    ...snapshot,
    metadata: {
      collectedAt: new Date().toISOString(),
      runtime: process.versions?.electron ? "electron" : "node",
      platform: process.platform,
      architecture: process.arch
    }
  };
}

export async function collectMetrics() {
  /** @type {Record<string, () => Promise<unknown>>} */
  const tasks = {
    cpu: async () => getCpuLoadFromOs(),
    memory: () => native.getMemoryInfo(),
    cpuFrequency: async () => getCpuSpeedFromOs(),
    cpuTemperature: () => native.getCpuTemperature(),
    diskIO: () => native.getDiskIO(),
    network: () => native.getNetworkStats()
  };

  const names = Object.keys(tasks);
  const results = await Promise.allSettled(names.map((name) => tasks[name]()));
  /** @type {Record<string, unknown>} */
  const metrics = {};

  names.forEach((name, index) => {
    const result = results[index];
    metrics[name] = result.status === "fulfilled"
      ? { available: true, data: result.value }
      : asErrorInfo(result.reason);
  });

  return {
    ...metrics,
    metadata: { collectedAt: new Date().toISOString() }
  };
}

export async function getCapabilities() {
  return {
    runtime: process.versions?.electron ? "electron" : "node",
    platform: process.platform,
    architecture: process.arch,
    sections: AVAILABLE_SECTIONS,
    optionalSections: OPTIONAL_SECTIONS,
    metrics: ["cpu", "memory", "cpuFrequency", "cpuTemperature", "diskIO", "network"],
    elevatedSnapshot: process.platform === "win32" || process.platform === "darwin" || process.platform === "linux",
    notes: [
      "Powered purely by Node.js built-ins and native OS interfaces (zero runtime dependencies).",
      "Availability depends on operating system, permissions, drivers and hardware.",
      "Some temperature, GPU and device fields may be unavailable without elevated privileges.",
      "Use getElevatedSnapshot() to opt in to a one-time OS permission prompt for restricted firmware/hardware fields."
    ]
  };
}
