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

/**
 * Parse `ps` output rows formatted as: `pid ppid pcpu pmem rss state user comm`.
 * @param {string} text
 * @returns {Array<{
 *   pid: number,
 *   ppid: number,
 *   cpuPercent: number,
 *   memPercent: number,
 *   memoryBytes: number,
 *   state: string,
 *   user: string,
 *   name: string
 * }>}
 */
export function parsePsProcesses(text) {
  /** @type {Array<{ pid: number, ppid: number, cpuPercent: number, memPercent: number, memoryBytes: number, state: string, user: string, name: string }>} */
  const processes = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^(\d+)\s+(\d+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(.+)$/);
    if (!match) continue;
    processes.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      cpuPercent: Number(match[3]),
      memPercent: Number(match[4]),
      memoryBytes: Number(match[5]) * 1024,
      state: match[6],
      user: match[7],
      name: match[8].trim()
    });
  }
  return processes;
}

/** @type {{ timestamp: number, byIface: Map<string, { rx: number, tx: number }> } | null} */
let prevNetSample = null;
/** @type {{ timestamp: number, rIO: number, wIO: number } | null} */
let prevDiskSample = null;

/**
 * Reset internal network and disk rate baselines (useful for unit tests).
 */
export function resetRateSamples() {
  prevNetSample = null;
  prevDiskSample = null;
}

/**
 * Enrich cumulative network interface byte counters with per-second rates (`rx_sec`, `tx_sec`).
 * Rates are `null` on the first sample (no prior baseline) and clamped `>= 0`.
 * @param {Array<{ iface: string, rx_bytes: number, tx_bytes: number }>} stats
 * @param {number} [nowMs]
 */
export function enrichNetworkStatsWithRates(stats, nowMs = Date.now()) {
  const prev = prevNetSample;
  const elapsedSec = prev ? (nowMs - prev.timestamp) / 1000 : 0;
  /** @type {Map<string, { rx: number, tx: number }>} */
  const nextByIface = new Map();

  const enriched = stats.map((entry) => {
    const rx = Number(entry.rx_bytes ?? 0);
    const tx = Number(entry.tx_bytes ?? 0);
    nextByIface.set(entry.iface, { rx, tx });

    const prevEntry = prev?.byIface.get(entry.iface);
    const hasRate = Boolean(prevEntry && elapsedSec > 0);
    const rx_sec = hasRate && prevEntry
      ? Number((Math.max(0, rx - prevEntry.rx) / elapsedSec).toFixed(2))
      : null;
    const tx_sec = hasRate && prevEntry
      ? Number((Math.max(0, tx - prevEntry.tx) / elapsedSec).toFixed(2))
      : null;

    return {
      iface: entry.iface,
      rx_bytes: rx,
      tx_bytes: tx,
      rx_sec,
      tx_sec
    };
  });

  prevNetSample = { timestamp: nowMs, byIface: nextByIface };
  return enriched;
}

/**
 * Enrich cumulative disk I/O counters with per-second IOPS rates (`rIO_sec`, `wIO_sec`)
 * when not already provided by the OS.
 * @param {{ rIO: number, wIO: number, tIO?: number, rIO_sec?: number | null, wIO_sec?: number | null }} diskIO
 * @param {number} [nowMs]
 */
export function enrichDiskIOWithRates(diskIO, nowMs = Date.now()) {
  const rIO = Number(diskIO.rIO ?? 0);
  const wIO = Number(diskIO.wIO ?? 0);
  const prev = prevDiskSample;
  const elapsedSec = prev ? (nowMs - prev.timestamp) / 1000 : 0;

  const rIO_sec = typeof diskIO.rIO_sec === "number"
    ? diskIO.rIO_sec
    : (prev && elapsedSec > 0
      ? Number((Math.max(0, rIO - prev.rIO) / elapsedSec).toFixed(2))
      : null);
  const wIO_sec = typeof diskIO.wIO_sec === "number"
    ? diskIO.wIO_sec
    : (prev && elapsedSec > 0
      ? Number((Math.max(0, wIO - prev.wIO) / elapsedSec).toFixed(2))
      : null);

  prevDiskSample = { timestamp: nowMs, rIO, wIO };
  return {
    ...diskIO,
    rIO,
    wIO,
    rIO_sec,
    wIO_sec
  };
}
