import * as si from "systeminformation";
import { asErrorInfo } from "./errors.js";

/** @type {Record<string, () => Promise<unknown>>} */
const collectors = {
  system: () => si.osInfo(),
  cpu: () => si.cpu(),
  memory: () => si.mem(),
  motherboard: () => si.baseboard(),
  bios: () => si.bios(),
  gpu: async () => {
    const [controllers, displays] = await Promise.all([si.gpu(), si.displays()]);
    return { controllers, displays };
  },
  disks: async () => ({
    layout: await si.diskLayout(),
    filesystems: await si.fsSize()
  }),
  network: () => si.networkInterfaces(),
  usb: () => si.usb(),
  pci: () => si.pci()
};

export const AVAILABLE_SECTIONS = Object.freeze(Object.keys(collectors));

/** @param {string} name */
export async function collectSection(name) {
  const collector = collectors[name];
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
      runtime: "node",
      platform: process.platform,
      architecture: process.arch
    }
  };
}

export async function collectMetrics() {
  /** @type {Record<string, () => Promise<unknown>>} */
  const tasks = {
    cpu: () => si.cpuCurrentLoad(),
    memory: () => si.mem(),
    cpuFrequency: () => si.cpuCurrentSpeed(),
    cpuTemperature: () => si.cpuTemperature(),
    diskIO: () => si.disksIO(),
    network: () => si.networkStats()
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
    metrics: ["cpu", "memory", "cpuFrequency", "cpuTemperature", "diskIO", "network"],
    elevatedSnapshot: process.platform === "win32" || process.platform === "darwin" || process.platform === "linux",
    notes: [
      "Availability depends on operating system, permissions, drivers and hardware.",
      "Some temperature, GPU and device fields may be unavailable.",
      "Use getElevatedSnapshot() to opt in to a one-time OS permission prompt for restricted firmware/hardware fields."
    ]
  };
}