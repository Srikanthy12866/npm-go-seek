import { join } from "node:path";
import {
  enrichDiskIOWithRates,
  enrichNetworkStatsWithRates,
  getCpuFromOs,
  getMemoryFromOs,
  getNetworkInterfacesFromOs,
  getStatFs,
  getSystemFromOs,
  parseKeyValues,
  parsePsProcesses,
  readDir,
  readText,
  runCommand
} from "./helpers.js";

/**
 * Parse Debian/Ubuntu `/var/lib/dpkg/status` entries into installed package records.
 * @param {string} text
 * @returns {Array<{ name: string, version: string, arch: string }>}
 */
export function parseDpkgStatus(text) {
  /** @type {Array<{ name: string, version: string, arch: string }>} */
  const packages = [];
  for (const block of text.split(/\r?\n\r?\n/)) {
    let name = "";
    let version = "";
    let arch = "";
    let installed = false;
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("Package:")) name = line.slice(8).trim();
      else if (line.startsWith("Version:")) version = line.slice(8).trim();
      else if (line.startsWith("Architecture:")) arch = line.slice(13).trim();
      else if (line.startsWith("Status:")) installed = line.includes("install ok installed");
    }
    if (installed && name) packages.push({ name, version, arch });
  }
  return packages;
}

/**
 * Read a single DMI attribute from `/sys/class/dmi/id/<name>`.
 * @param {string} name
 * @returns {Promise<string>}
 */
async function readDmi(name) {
  const val = await readText(`/sys/class/dmi/id/${name}`);
  return val ? val.trim() : "";
}

/**
 * Collect Linux OS metadata from `node:os` enriched with `/etc/os-release`.
 */
export async function getSystemInfo() {
  const base = getSystemFromOs();
  const osRelease = await readText("/etc/os-release");
  if (!osRelease) return base;
  const kv = parseKeyValues(osRelease);
  return {
    ...base,
    distro: kv.PRETTY_NAME || kv.NAME || base.distro,
    release: kv.VERSION_ID || base.release,
    codename: kv.VERSION_CODENAME || ""
  };
}

/**
 * Collect Linux CPU details from `node:os` enriched with `/proc/cpuinfo`.
 */
export async function getCpuInfo() {
  const base = getCpuFromOs();
  const cpuinfo = await readText("/proc/cpuinfo");
  if (!cpuinfo) return base;

  const lines = cpuinfo.split(/\r?\n/);
  let manufacturer = "";
  let brand = base.brand;
  const physicalIds = new Set();
  const coreKeys = new Set();
  let curPhysical = "0";

  for (const line of lines) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (key === "vendor_id" && !manufacturer) manufacturer = val;
    else if (key === "model name" && !brand) brand = val;
    else if (key === "physical id") {
      curPhysical = val;
      physicalIds.add(val);
    } else if (key === "core id") {
      coreKeys.add(`${curPhysical}:${val}`);
    }
  }

  return {
    ...base,
    manufacturer,
    brand,
    physicalCores: coreKeys.size || base.physicalCores,
    processors: physicalIds.size || 1
  };
}

/**
 * Collect Linux memory and swap usage from `/proc/meminfo` (falling back to `node:os`).
 */
export async function getMemoryInfo() {
  const base = getMemoryFromOs();
  const meminfo = await readText("/proc/meminfo");
  if (!meminfo) return base;

  /** @type {Record<string, number>} */
  const map = {};
  for (const line of meminfo.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z0-9_()]+):\s+(\d+)/);
    if (match) map[match[1]] = Number(match[2]) * 1024;
  }

  const total = map.MemTotal ?? base.total;
  const free = map.MemFree ?? base.free;
  const available = map.MemAvailable ?? free;
  const buffers = map.Buffers ?? 0;
  const cached = map.Cached ?? 0;
  const swaptotal = map.SwapTotal ?? 0;
  const swapfree = map.SwapFree ?? 0;

  return {
    total,
    free,
    used: Math.max(0, total - free),
    active: map.Active ?? Math.max(0, total - available),
    available,
    buffcache: buffers + cached,
    buffers,
    cached,
    swaptotal,
    swapused: Math.max(0, swaptotal - swapfree),
    swapfree
  };
}

/**
 * Collect baseboard vendor, model, version, serial, and asset tag from DMI sysfs.
 */
export async function getMotherboardInfo() {
  const [manufacturer, model, version, serial, assetTag] = await Promise.all([
    readDmi("board_vendor"),
    readDmi("board_name"),
    readDmi("board_version"),
    readDmi("board_serial"),
    readDmi("board_asset_tag")
  ]);
  return { manufacturer, model, version, serial, assetTag };
}

/**
 * Collect BIOS/UEFI vendor, version, release date, and revision from DMI sysfs.
 */
export async function getBiosInfo() {
  const [vendor, version, releaseDate, revision] = await Promise.all([
    readDmi("bios_vendor"),
    readDmi("bios_version"),
    readDmi("bios_date"),
    readDmi("bios_release")
  ]);
  return { vendor, version, releaseDate, revision, serial: "" };
}

/**
 * Enumerate PCI/PCIe devices via `lspci -mm`, falling back to `/sys/bus/pci/devices`.
 */
export async function getPciDevices() {
  try {
    const out = await runCommand("lspci", ["-mm"]);
    return out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const parts = line.match(/"[^"]*"|\S+/g)?.map((p) => p.replace(/^"|"$/g, "")) ?? [];
        return {
          bus: parts[0] ?? "",
          type: parts[1] ?? "",
          vendor: parts[2] ?? "",
          model: parts[3] ?? ""
        };
      });
  } catch {
    /** @type {Array<Record<string, string>>} */
    const devices = [];
    const base = "/sys/bus/pci/devices";
    const entries = await readDir(base).catch(() => []);
    for (const entry of entries) {
      const [vendor, device, cls] = await Promise.all([
        readText(join(base, entry, "vendor")),
        readText(join(base, entry, "device")),
        readText(join(base, entry, "class"))
      ]);
      devices.push({
        bus: entry,
        vendor: vendor?.trim() ?? "",
        deviceId: device?.trim() ?? "",
        type: cls?.trim() ?? ""
      });
    }
    return devices;
  }
}

/**
 * Identify GPU controllers by filtering PCI VGA/3D/display devices.
 */
export async function getGpuInfo() {
  const pci = await getPciDevices();
  const controllers = pci
    .filter((d) => {
      const t = String(d.type ?? "").toLowerCase();
      return t.includes("vga") || t.includes("3d") || t.includes("display") || t.startsWith("0x03");
    })
    .map((d) => ({
      vendor: String(d.vendor ?? ""),
      model: String(d.model ?? ("deviceId" in d ? d.deviceId : "") ?? ""),
      bus: String(d.bus ?? ""),
      vram: null,
      vramDynamic: false
    }));
  return { controllers, displays: [] };
}

const VIRTUAL_FS_TYPES = new Set([
  "proc",
  "sysfs",
  "devtmpfs",
  "devpts",
  "tmpfs",
  "securityfs",
  "cgroup",
  "cgroup2",
  "pstore",
  "bpf",
  "debugfs",
  "tracefs",
  "fusectl",
  "configfs",
  "ramfs",
  "hugetlbfs",
  "mqueue",
  "autofs",
  "nsfs",
  "overlay",
  "squashfs",
  "efivarfs",
  "binfmt_misc",
  "rpc_pipefs"
]);

/**
 * Parse Linux `/proc/mounts` into deduplicated local filesystem mount entries.
 * @param {string} text
 * @returns {Array<{ fs: string, mount: string, type: string, rw: boolean }>}
 */
export function parseLinuxMounts(text) {
  /** @type {Array<{ fs: string, mount: string, type: string, rw: boolean }>} */
  const mounts = [];
  const seen = new Set();

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const cols = line.split(/\s+/);
    if (cols.length < 4) continue;
    const fs = cols[0];
    const mount = cols[1].replace(/\\040/g, " ");
    const type = cols[2];
    const opts = cols[3];

    if (VIRTUAL_FS_TYPES.has(type)) continue;
    if (!fs.startsWith("/dev/")) continue;
    if (seen.has(mount)) continue;
    seen.add(mount);

    mounts.push({
      fs,
      mount,
      type,
      rw: opts.split(",").includes("rw")
    });
  }

  return mounts;
}

/**
 * Collect physical disks (`lsblk` or `/sys/block`) and mounted filesystem usage (`/proc/mounts` + `statfs`).
 */
export async function getDiskInfo() {
  /** @type {Array<Record<string, unknown>>} */
  let layout = [];
  try {
    const out = await runCommand("lsblk", ["-J", "-b", "-o", "NAME,SIZE,MODEL,SERIAL,TYPE,TRAN"]);
    const parsed = JSON.parse(out);
    layout = (parsed.blockdevices ?? [])
      .filter((/** @type {{ type?: string }} */ d) => d.type === "disk")
      .map((/** @type {Record<string, unknown>} */ d) => ({
        device: `/dev/${d.name ?? ""}`,
        name: String(d.model ?? ""),
        serialNum: String(d.serial ?? ""),
        size: Number(d.size ?? 0),
        interfaceType: String(d.tran ?? ""),
        type: "disk"
      }));
  } catch {
    const blocks = await readDir("/sys/block").catch(() => []);
    for (const blk of blocks) {
      if (blk.startsWith("loop") || blk.startsWith("ram")) continue;
      const [sectors, rotational, model] = await Promise.all([
        readText(`/sys/block/${blk}/size`),
        readText(`/sys/block/${blk}/queue/rotational`),
        readText(`/sys/block/${blk}/device/model`)
      ]);
      layout.push({
        device: `/dev/${blk}`,
        name: model?.trim() ?? "",
        size: sectors ? Number(sectors.trim()) * 512 : 0,
        type: rotational?.trim() === "0" ? "SSD" : "HDD"
      });
    }
  }

  /** @type {Array<Record<string, unknown>>} */
  const filesystems = [];
  const rawMounts = await readText("/proc/mounts");
  const mountEntries = rawMounts ? parseLinuxMounts(rawMounts) : [];
  const targets = mountEntries.length > 0
    ? mountEntries
    : [{ fs: "/", mount: "/", type: "", rw: true }];

  for (const entry of targets) {
    try {
      const stats = await getStatFs(entry.mount);
      const size = stats.blocks * stats.bsize;
      const available = stats.bavail * stats.bsize;
      const used = Math.max(0, size - stats.bfree * stats.bsize);
      filesystems.push({
        fs: entry.fs,
        mount: entry.mount,
        type: entry.type,
        size,
        used,
        available,
        use: size > 0 ? Number(((used / size) * 100).toFixed(2)) : 0,
        rw: entry.rw
      });
    } catch {
      // Skip inaccessible mount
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
 * Enumerate connected USB devices via `lsusb`, falling back to `/sys/bus/usb/devices`.
 */
export async function getUsbDevices() {
  try {
    const out = await runCommand("lsusb", []);
    return out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const match = line.match(/^Bus\s+(\d+)\s+Device\s+(\d+):\s+ID\s+([0-9a-fA-F:]+)\s*(.*)$/);
        return match
          ? { bus: Number(match[1]), deviceId: Number(match[2]), id: match[3], name: match[4] ?? "" }
          : { name: line };
      });
  } catch {
    /** @type {Array<Record<string, string>>} */
    const devices = [];
    const base = "/sys/bus/usb/devices";
    const entries = await readDir(base).catch(() => []);
    for (const entry of entries) {
      const [idVendor, idProduct, manufacturer, product] = await Promise.all([
        readText(join(base, entry, "idVendor")),
        readText(join(base, entry, "idProduct")),
        readText(join(base, entry, "manufacturer")),
        readText(join(base, entry, "product"))
      ]);
      if (!idVendor || !idProduct) continue;
      devices.push({
        id: `${idVendor.trim()}:${idProduct.trim()}`,
        manufacturer: manufacturer?.trim() ?? "",
        vendor: manufacturer?.trim() ?? "",
        name: product?.trim() ?? entry
      });
    }
    return devices;
  }
}

/**
 * Parse installed Debian/Ubuntu packages from `/var/lib/dpkg/status`.
 */
export async function getInstalledSoftware() {
  const raw = await readText("/var/lib/dpkg/status");
  if (raw) return parseDpkgStatus(raw);
  throw new Error("No supported package database found (/var/lib/dpkg/status).");
}

/**
 * Read CPU thermal readings in Celsius from `/sys/class/thermal` or `/sys/class/hwmon`.
 */
export async function getCpuTemperature() {
  /** @type {number[]} */
  const temps = [];
  const zones = await readDir("/sys/class/thermal").catch(() => []);
  for (const zone of zones) {
    if (!zone.startsWith("thermal_zone")) continue;
    const raw = await readText(`/sys/class/thermal/${zone}/temp`);
    const trimmed = raw?.trim();
    const val = trimmed ? Number(trimmed) : NaN;
    if (Number.isFinite(val)) temps.push(val > 1000 ? Number((val / 1000).toFixed(2)) : val);
  }
  if (temps.length === 0) {
    const hwmons = await readDir("/sys/class/hwmon").catch(() => []);
    for (const hm of hwmons) {
      const files = await readDir(`/sys/class/hwmon/${hm}`).catch(() => []);
      for (const f of files) {
        if (!/^temp\d+_input$/.test(f)) continue;
        const raw = await readText(`/sys/class/hwmon/${hm}/${f}`);
        const trimmed = raw?.trim();
        const val = trimmed ? Number(trimmed) : NaN;
        if (Number.isFinite(val)) temps.push(val > 1000 ? Number((val / 1000).toFixed(2)) : val);
      }
    }
  }
  if (temps.length === 0) {
    throw new Error("No readable thermal sensors found under /sys/class/thermal or /sys/class/hwmon.");
  }
  return { main: temps[0], cores: temps, max: Math.max(...temps) };
}

/**
 * Sum whole-disk read/write I/O counters from `/proc/diskstats` and attach per-second rates.
 */
export async function getDiskIO() {
  const raw = await readText("/proc/diskstats");
  if (!raw) throw new Error("/proc/diskstats is unavailable.");
  let rIO = 0;
  let wIO = 0;
  for (const line of raw.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 10) continue;
    const name = parts[2];
    if (!/^(sd[a-z]+|nvme\d+n\d+|vd[a-z]+)$/.test(name)) continue;
    rIO += Number(parts[3] ?? 0);
    wIO += Number(parts[7] ?? 0);
  }
  return enrichDiskIOWithRates({ rIO, wIO, tIO: rIO + wIO });
}

/**
 * Parse per-interface rx/tx byte counters from `/proc/net/dev` and attach per-second rates.
 */
export async function getNetworkStats() {
  const raw = await readText("/proc/net/dev");
  if (!raw) throw new Error("/proc/net/dev is unavailable.");
  /** @type {Array<{ iface: string, rx_bytes: number, tx_bytes: number }>} */
  const stats = [];
  for (const line of raw.split(/\r?\n/).slice(2)) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const iface = line.slice(0, idx).trim();
    const cols = line.slice(idx + 1).trim().split(/\s+/);
    stats.push({
      iface,
      rx_bytes: Number(cols[0] ?? 0),
      tx_bytes: Number(cols[8] ?? 0)
    });
  }
  return enrichNetworkStatsWithRates(stats);
}

/**
 * Parse Linux `/sys/class/power_supply/*` entries into a normalized battery info object.
 * @param {Array<Record<string, string | null>>} entries
 */
export function parseLinuxBatteryEntries(entries) {
  let acConnected = null;
  const batteries = [];

  for (const entry of entries) {
    const type = (entry.type ?? "").trim().toLowerCase();
    if (type === "mains" || type === "usb") {
      if (entry.online !== null && entry.online !== undefined && entry.online.trim() !== "") {
        acConnected = entry.online.trim() === "1" || acConnected === true;
      }
      continue;
    }
    if (type !== "battery") continue;

    const status = (entry.status ?? "").trim();
    const parseNum = (/** @type {string | null | undefined} */ raw) => {
      const trimmed = raw?.trim();
      const n = trimmed ? Number(trimmed) : NaN;
      return Number.isFinite(n) ? n : null;
    };

    const capacity = parseNum(entry.capacity);
    const cycleCount = parseNum(entry.cycle_count);
    const maxCap = parseNum(entry.energy_full) ?? parseNum(entry.charge_full);
    const designCap = parseNum(entry.energy_full_design) ?? parseNum(entry.charge_full_design);
    const currentCap = parseNum(entry.energy_now) ?? parseNum(entry.charge_now);
    const voltage = parseNum(entry.voltage_now);
    const healthPercent = maxCap !== null && designCap !== null && designCap > 0
      ? Number(((maxCap / designCap) * 100).toFixed(2))
      : null;

    batteries.push({
      name: (entry.name ?? "").trim(),
      status: status || "unknown",
      isCharging: status.toLowerCase() === "charging",
      percent: capacity,
      cycleCount,
      maxCapacity: maxCap,
      designCapacity: designCap,
      currentCapacity: currentCap,
      healthPercent,
      voltage: voltage !== null ? Number((voltage / 1_000_000).toFixed(3)) : null,
      manufacturer: (entry.manufacturer ?? "").trim() || null,
      model: (entry.model_name ?? "").trim() || null
    });
  }

  const primary = batteries[0];
  if (!primary) {
    return {
      hasBattery: false,
      isCharging: false,
      acConnected,
      percent: null,
      status: "no-battery",
      cycleCount: null,
      healthPercent: null,
      batteries: []
    };
  }

  return {
    hasBattery: true,
    isCharging: primary.isCharging,
    acConnected,
    percent: primary.percent,
    status: primary.status,
    cycleCount: primary.cycleCount,
    healthPercent: primary.healthPercent,
    batteries
  };
}

/**
 * Collect battery and AC adapter status from `/sys/class/power_supply`.
 */
export async function getBatteryInfo() {
  const base = "/sys/class/power_supply";
  const names = await readDir(base).catch(() => []);
  /** @type {Array<Record<string, string | null>>} */
  const entries = [];

  const fields = [
    "type",
    "online",
    "status",
    "capacity",
    "cycle_count",
    "energy_full",
    "energy_full_design",
    "energy_now",
    "charge_full",
    "charge_full_design",
    "charge_now",
    "voltage_now",
    "manufacturer",
    "model_name"
  ];

  for (const name of names) {
    const dir = join(base, name);
    const values = await Promise.all(fields.map((f) => readText(join(dir, f))));
    /** @type {Record<string, string | null>} */
    const record = { name };
    fields.forEach((f, idx) => {
      record[f] = values[idx];
    });
    entries.push(record);
  }

  return parseLinuxBatteryEntries(entries);
}

/**
 * List running processes on Linux via `ps`.
 */
export async function getProcesses() {
  const out = await runCommand("ps", ["-eo", "pid=,ppid=,pcpu=,pmem=,rss=,stat=,user=,comm="]);
  return parsePsProcesses(out);
}
