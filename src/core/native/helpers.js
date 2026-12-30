import { execFile } from "node:child_process";
import { readFile, readdir, statfs } from "node:fs/promises";
import os from "node:os";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const defaultDeps = {
  execFileAsync,
  readFile,
  readdir,
  statfs
};
let deps = { ...defaultDeps };

/**
 * Override internal native helper dependencies in unit tests.
 * @internal
 * @param {Partial<typeof defaultDeps>} [overrides]
 */
export function setNativeHelpersDepsForTesting(overrides) {
  deps = overrides ? { ...defaultDeps, ...overrides } : { ...defaultDeps };
}

/**
 * Run a command safely via execFile without spawning a shell.
 * @param {string} command
 * @param {string[]} args
 * @param {{ timeout?: number, maxBuffer?: number }} [options]
 * @returns {Promise<string>}
 */
export async function runCommand(command, args, { timeout = 15_000, maxBuffer = 16 * 1024 * 1024 } = {}) {
  const { stdout } = await deps.execFileAsync(command, args, {
    timeout,
    maxBuffer,
    windowsHide: true,
    encoding: "utf8"
  });
  return stdout;
}

/**
 * Read a UTF-8 text file, returning null if missing or unreadable.
 * @param {string} filePath
 * @returns {Promise<string | null>}
 */
export async function readText(filePath) {
  try {
    return await deps.readFile(filePath, "utf8");
  } catch {
    return null;
  }
}

/**
 * Read entries in a directory via injectable fs helper.
 * @param {string} dirPath
 * @returns {Promise<string[]>}
 */
export async function readDir(dirPath) {
  return deps.readdir(dirPath);
}

/**
 * Read filesystem statistics via injectable fs helper.
 * @param {string} targetPath
 * @returns {Promise<import("node:fs").StatsFs>}
 */
export async function getStatFs(targetPath) {
  return deps.statfs(targetPath);
}

/**
 * Normalize a JSON-parsed value that may be a single object, array, or null into an array.
 * @template T
 * @param {T | T[] | null | undefined} value
 * @returns {T[]}
 */
export function toArray(value) {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/**
 * Parse key=value lines into a plain object (stripping optional surrounding quotes).
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseKeyValues(text) {
  /** @type {Record<string, string>} */
  const result = {};
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf("=");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^"(.*)"$/, "$1");
    if (key) result[key] = val;
  }
  return result;
}

/** @type {{ idle: number, total: number, cores: Array<{ idle: number, total: number }> } | null} */
let prevCpuSample = null;

/**
 * Compute aggregate and per-core CPU load percentages from os.cpus() tick deltas.
 */
export function getCpuLoadFromOs() {
  const cpus = os.cpus();
  const cores = cpus.map((cpu) => {
    const { user, nice, sys, idle, irq } = cpu.times;
    const total = user + nice + sys + idle + irq;
    return { idle, total };
  });
  const totalIdle = cores.reduce((sum, c) => sum + c.idle, 0);
  const totalAll = cores.reduce((sum, c) => sum + c.total, 0);

  let currentLoad = 0;
  /** @type {Array<{ load: number }>} */
  let perCore = cores.map(() => ({ load: 0 }));

  if (prevCpuSample && prevCpuSample.cores.length === cores.length) {
    const deltaTotal = totalAll - prevCpuSample.total;
    const deltaIdle = totalIdle - prevCpuSample.idle;
    currentLoad = deltaTotal > 0
      ? Number(Math.min(100, Math.max(0, ((deltaTotal - deltaIdle) / deltaTotal) * 100)).toFixed(2))
      : 0;

    perCore = cores.map((core, index) => {
      const prev = prevCpuSample ? prevCpuSample.cores[index] : core;
      const dTotal = core.total - prev.total;
      const dIdle = core.idle - prev.idle;
      return {
        load: dTotal > 0
          ? Number(Math.min(100, Math.max(0, ((dTotal - dIdle) / dTotal) * 100)).toFixed(2))
          : 0
      };
    });
  } else {
    currentLoad = totalAll > 0
      ? Number(Math.min(100, Math.max(0, ((totalAll - totalIdle) / totalAll) * 100)).toFixed(2))
      : 0;
    perCore = cores.map((core) => ({
      load: core.total > 0
        ? Number(Math.min(100, Math.max(0, ((core.total - core.idle) / core.total) * 100)).toFixed(2))
        : 0
    }));
  }

  prevCpuSample = { idle: totalIdle, total: totalAll, cores };

  return {
    avgLoad: os.loadavg()[0] ?? 0,
    currentLoad,
    cpus: perCore
  };
}

/**
 * Reset the internal CPU load sample baseline (useful for tests).
 */
export function resetCpuLoadSample() {
  prevCpuSample = null;
}

/**
 * Return CPU frequency readings in GHz using os.cpus().
 */
export function getCpuSpeedFromOs() {
  const speedsGhz = os.cpus().map((cpu) => Number((cpu.speed / 1000).toFixed(3)));
  const min = speedsGhz.length ? Math.min(...speedsGhz) : 0;
  const max = speedsGhz.length ? Math.max(...speedsGhz) : 0;
  const avg = speedsGhz.length
    ? Number((speedsGhz.reduce((sum, s) => sum + s, 0) / speedsGhz.length).toFixed(3))
    : 0;
  return { min, max, avg, cores: speedsGhz };
}

/**
 * Return basic OS memory metrics via node:os.
 */
export function getMemoryFromOs() {
  const total = os.totalmem();
  const free = os.freemem();
  const used = Math.max(0, total - free);
  return {
    total,
    free,
    used,
    active: used,
    available: free,
    buffcache: 0,
    buffers: 0,
    cached: 0,
    swaptotal: 0,
    swapused: 0,
    swapfree: 0
  };
}

/**
 * Return basic network interface list via node:os.
 */
export function getNetworkInterfacesFromOs() {
  const interfaces = os.networkInterfaces();
  /** @type {Array<Record<string, unknown>>} */
  const result = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries || entries.length === 0) continue;
    const v4 = entries.find((e) => e.family === "IPv4");
    const v6 = entries.find((e) => e.family === "IPv6");
    const ref = v4 ?? v6 ?? entries[0];
    result.push({
      iface: name,
      ifaceName: name,
      ip4: v4?.address ?? "",
      ip4subnet: v4?.netmask ?? "",
      ip6: v6?.address ?? "",
      ip6subnet: v6?.netmask ?? "",
      mac: ref?.mac ?? "",
      internal: Boolean(ref?.internal),
      operstate: ref?.internal ? "unknown" : "up",
      virtual: false,
      type: ""
    });
  }

  return result;
}

/**
 * Return basic static CPU info via node:os.
 */
export function getCpuFromOs() {
  const cpus = os.cpus();
  const first = cpus[0];
  const speedGhz = first ? Number((first.speed / 1000).toFixed(2)) : 0;
  return {
    manufacturer: "",
    brand: first?.model?.trim() ?? "",
    speed: speedGhz,
    speedMin: speedGhz,
    speedMax: speedGhz,
    cores: cpus.length,
    physicalCores: cpus.length,
    processors: 1
  };
}

/**
 * Return basic static OS info via node:os.
 */
export function getSystemFromOs() {
  return {
    platform: os.platform(),
    distro: os.type(),
    release: os.release(),
    codename: "",
    kernel: os.release(),
    arch: os.arch(),
    hostname: os.hostname(),
    fqdn: os.hostname(),
    build: os.version?.() ?? "",
    uptime: os.uptime()
  };
}
