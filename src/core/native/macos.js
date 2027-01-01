import {
  enrichNetworkStatsWithRates,
  getCpuFromOs,
  getMemoryFromOs,
  getNetworkInterfacesFromOs,
  getStatFs,
  getSystemFromOs,
  parsePsProcesses,
  runCommand
} from "./helpers.js";

/**
 * Run `system_profiler <dataType> -json` and return parsed JSON object.
 * @param {string} dataType
 * @returns {Promise<Record<string, unknown>>}
 */
async function profiler(dataType) {
  const out = await runCommand("system_profiler", [dataType, "-json"], { timeout: 25_000 });
  return /** @type {Record<string, unknown>} */ (JSON.parse(out));
}

/**
 * Collect macOS version details from `sw_vers` over `node:os` defaults.
 */
export async function getSystemInfo() {
  const base = getSystemFromOs();
  try {
    const [name, version, build] = await Promise.all([
      runCommand("sw_vers", ["-productName"]).catch(() => "macOS"),
      runCommand("sw_vers", ["-productVersion"]).catch(() => base.release),
      runCommand("sw_vers", ["-buildVersion"]).catch(() => base.build)
    ]);
    return {
      ...base,
      distro: name.trim(),
      release: version.trim(),
      build: build.trim()
    };
  } catch {
    return base;
  }
}

/**
 * Collect macOS CPU brand and core counts via `sysctl`.
 */
export async function getCpuInfo() {
  const base = getCpuFromOs();
  try {
    const [brand, physical] = await Promise.all([
      runCommand("sysctl", ["-n", "machdep.cpu.brand_string"]).catch(() => base.brand),
      runCommand("sysctl", ["-n", "hw.physicalcpu"]).catch(() => String(base.physicalCores))
    ]);
    return {
      ...base,
      brand: brand.trim() || base.brand,
      physicalCores: Number(physical.trim()) || base.physicalCores
    };
  } catch {
    return base;
  }
}

/**
 * Collect macOS memory statistics via `node:os`.
 */
export async function getMemoryInfo() {
  return getMemoryFromOs();
}

/**
 * Collect Mac model/hardware identifiers from `system_profiler SPHardwareDataType`.
 */
export async function getMotherboardInfo() {
  const data = await profiler("SPHardwareDataType");
  const hw = /** @type {Array<Record<string, unknown>>} */ (data.SPHardwareDataType ?? [])[0] ?? {};
  return {
    manufacturer: "Apple",
    model: String(hw.machine_model ?? ""),
    version: String(hw.machine_name ?? ""),
    serial: String(hw.serial_number ?? ""),
    assetTag: ""
  };
}

/**
 * Collect Boot ROM / system firmware version from `system_profiler SPHardwareDataType`.
 */
export async function getBiosInfo() {
  const data = await profiler("SPHardwareDataType");
  const hw = /** @type {Array<Record<string, unknown>>} */ (data.SPHardwareDataType ?? [])[0] ?? {};
  return {
    vendor: "Apple",
    version: String(hw.boot_rom_version ?? hw.system_firmware_version ?? ""),
    releaseDate: "",
    serial: String(hw.serial_number ?? "")
  };
}

/**
 * Collect macOS GPU controllers and displays from `system_profiler SPDisplaysDataType`.
 */
export async function getGpuInfo() {
  const data = await profiler("SPDisplaysDataType");
  const items = /** @type {Array<Record<string, unknown>>} */ (data.SPDisplaysDataType ?? []);
  const controllers = items.map((item) => ({
    vendor: String(item.spdisplays_vendor ?? ""),
    model: String(item.sppci_model ?? item._name ?? ""),
    vram: null,
    vramDynamic: false
  }));
  /** @type {Array<Record<string, unknown>>} */
  const displays = [];
  for (const item of items) {
    const ndrvs = /** @type {Array<Record<string, unknown>>} */ (item.spdisplays_ndrvs ?? []);
    for (const d of ndrvs) {
      displays.push({
        model: String(d._name ?? ""),
        main: d.spdisplays_main === "spdisplays_yes"
      });
    }
  }
  return { controllers, displays };
}

/**
 * Parse macOS `df -kP` output into local `/dev/` filesystem entries.
 * @param {string} text
 */
export function parseMacOsDf(text) {
  /** @type {Array<Record<string, unknown>>} */
  const filesystems = [];
  const seen = new Set();

  for (const line of text.split(/\r?\n/).slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 6) continue;
    const fs = cols[0];
    if (!fs.startsWith("/dev/")) continue;
    const mount = cols.slice(5).join(" ");
    if (seen.has(mount)) continue;
    seen.add(mount);

    const size = Number(cols[1]) * 1024;
    const used = Number(cols[2]) * 1024;
    const available = Number(cols[3]) * 1024;
    filesystems.push({
      fs,
      mount,
      type: "apfs",
      size,
      used,
      available,
      use: size > 0 ? Number(((used / size) * 100).toFixed(2)) : 0,
      rw: true
    });
  }
  return filesystems;
}

/**
 * Collect macOS storage layout (`SPStorageDataType`) and filesystem capacities (`df -kP` / `statfs`).
 */
export async function getDiskInfo() {
  /** @type {Array<Record<string, unknown>>} */
  let layout = [];
  try {
    const data = await profiler("SPStorageDataType");
    const items = /** @type {Array<Record<string, unknown>>} */ (data.SPStorageDataType ?? []);
    layout = items.map((item) => {
      const drive = /** @type {Record<string, unknown> | undefined} */ (item.physical_drive);
      return {
        device: String(item.bsd_name ?? ""),
        name: String(item._name ?? ""),
        size: Number(item.size_in_bytes ?? 0),
        type: String(drive?.medium_type ?? "")
      };
    });
  } catch {
    layout = [];
  }

  /** @type {Array<Record<string, unknown>>} */
  let filesystems = [];
  try {
    const dfOut = await runCommand("df", ["-kP"]);
    filesystems = parseMacOsDf(dfOut);
  } catch {
    filesystems = [];
  }

  if (filesystems.length === 0) {
    try {
      const stats = await getStatFs("/");
      const size = stats.blocks * stats.bsize;
      const available = stats.bavail * stats.bsize;
      const used = Math.max(0, size - stats.bfree * stats.bsize);
      filesystems.push({
        fs: "/",
        mount: "/",
        type: "apfs",
        size,
        used,
        available,
        use: size > 0 ? Number(((used / size) * 100).toFixed(2)) : 0,
        rw: true
      });
    } catch {
      // ignore
    }
  }
  return { layout, filesystems };
}

/**
 * Collect local network interfaces via `node:os`.
 */
export async function getNetworkInfo() {
  return getNetworkInterfacesFromOs();
}

/**
 * Enumerate USB devices via `system_profiler SPUSBDataType`.
 */
export async function getUsbDevices() {
  const data = await profiler("SPUSBDataType");
  return /** @type {Array<Record<string, unknown>>} */ (data.SPUSBDataType ?? []);
}

/**
 * Enumerate PCI devices via `system_profiler SPPCIDataType`.
 */
export async function getPciDevices() {
  const data = await profiler("SPPCIDataType");
  return /** @type {Array<Record<string, unknown>>} */ (data.SPPCIDataType ?? []);
}

/**
 * List installed applications via `system_profiler SPApplicationsDataType`.
 */
export async function getInstalledSoftware() {
  const data = await profiler("SPApplicationsDataType");
  const apps = /** @type {Array<Record<string, unknown>>} */ (data.SPApplicationsDataType ?? []);
  return apps.map((app) => ({
    name: String(app._name ?? ""),
    version: String(app.version ?? ""),
    path: String(app.path ?? "")
  }));
}

/**
 * Reject honestly on macOS where CPU temperature requires elevated tooling.
 */
export async function getCpuTemperature() {
  throw new Error("CPU temperature requires privileged sensors or vendor tooling on macOS.");
}

/**
 * Reject honestly on macOS where native disk I/O counters are not exposed via built-ins.
 */
export async function getDiskIO() {
  throw new Error("Disk I/O counters are not exposed directly without extra macOS tooling.");
}

/**
 * Parse macOS `netstat -ibn` output into per-interface byte counters.
 * Indexes from the end of each row so both 10-column (blank Address) and
 * 11-column rows map Ibytes and Obytes accurately.
 * @param {string} out
 * @returns {Array<{ iface: string, rx_bytes: number, tx_bytes: number }>}
 */
export function parseMacOsNetstatStats(out) {
  /** @type {Array<{ iface: string, rx_bytes: number, tx_bytes: number }>} */
  const stats = [];
  const seen = new Set();
  for (const line of out.split(/\r?\n/).slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 10) continue;
    const iface = cols[0];
    if (seen.has(iface)) continue;
    const rx = Number(cols[cols.length - 5]);
    const tx = Number(cols[cols.length - 2]);
    if (!Number.isFinite(rx) || !Number.isFinite(tx)) continue;
    seen.add(iface);
    stats.push({
      iface,
      rx_bytes: rx,
      tx_bytes: tx
    });
  }
  return stats;
}

/**
 * Parse per-interface rx/tx byte counters via `netstat -ibn` and attach per-second rates.
 */
export async function getNetworkStats() {
  const out = await runCommand("netstat", ["-ibn"]);
  return enrichNetworkStatsWithRates(parseMacOsNetstatStats(out));
}

/**
 * Parse macOS `pmset -g batt` output into a normalized battery info object.
 * @param {string} text
 */
export function parseMacOsPmsetBattery(text) {
  const acConnected = /'AC Power'/i.test(text);
  const match = text.match(/(\d+)%;\s*([^;]+);/);
  if (!match) {
    return {
      hasBattery: false,
      isCharging: false,
      acConnected: /Power/i.test(text) ? acConnected : null,
      percent: null,
      status: "no-battery",
      cycleCount: null,
      healthPercent: null,
      batteries: []
    };
  }

  const percent = Number(match[1]);
  const status = match[2].trim();
  const isCharging = /^charging$/i.test(status);
  const battery = {
    name: "InternalBattery",
    status,
    isCharging,
    percent,
    cycleCount: null,
    maxCapacity: null,
    designCapacity: null,
    currentCapacity: null,
    healthPercent: null,
    voltage: null,
    manufacturer: "Apple",
    model: null
  };

  return {
    hasBattery: true,
    isCharging,
    acConnected,
    percent,
    status,
    cycleCount: null,
    healthPercent: null,
    batteries: [battery]
  };
}

/**
 * Collect battery and AC power status via `pmset -g batt`.
 */
export async function getBatteryInfo() {
  const out = await runCommand("pmset", ["-g", "batt"]);
  return parseMacOsPmsetBattery(out);
}

/**
 * List running processes on macOS via `ps`.
 */
export async function getProcesses() {
  const out = await runCommand("ps", ["-axo", "pid=,ppid=,pcpu=,pmem=,rss=,state=,user=,comm="]);
  return parsePsProcesses(out);
}
