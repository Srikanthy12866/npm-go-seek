import os from "node:os";
import {
  enrichNetworkStatsWithRates,
  getCpuFromOs,
  getMemoryFromOs,
  getNetworkInterfacesFromOs,
  getSystemFromOs,
  runCommand,
  toArray
} from "./helpers.js";

/**
 * Execute a read-only PowerShell script and parse its JSON stdout.
 * @param {string} script
 * @param {number} [timeout]
 * @returns {Promise<unknown>}
 */
async function runPowerShellJson(script, timeout = 20_000) {
  const wrapped = `$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; ${script} | ConvertTo-Json -Depth 5 -Compress`;
  const stdout = await runCommand(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", wrapped],
    { timeout }
  );
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  return JSON.parse(trimmed);
}

/**
 * Collect Windows OS caption, version, build, and serial via PowerShell CIM.
 */
export async function getSystemInfo() {
  const base = getSystemFromOs();
  try {
    const raw = /** @type {Record<string, unknown> | null} */ (
      await runPowerShellJson(
        "Get-CimInstance -ClassName Win32_OperatingSystem | Select-Object -First 1 Caption, Version, BuildNumber, OSArchitecture, CSName, SerialNumber"
      )
    );
    if (!raw) return base;
    return {
      ...base,
      distro: String(raw.Caption ?? base.distro).trim(),
      release: String(raw.Version ?? base.release),
      build: String(raw.BuildNumber ?? base.build),
      serial: raw.SerialNumber ?? ""
    };
  } catch {
    return base;
  }
}

/**
 * Collect Windows CPU details via `Win32_Processor` CIM query.
 */
export async function getCpuInfo() {
  const base = getCpuFromOs();
  try {
    const list = toArray(
      /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
        await runPowerShellJson(
          "Get-CimInstance -ClassName Win32_Processor | Select-Object Name, Manufacturer, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed, CurrentClockSpeed, SocketDesignation"
        )
      )
    );
    const first = list[0];
    if (!first) return base;
    const physicalCores = list.reduce((sum, item) => sum + Number(item.NumberOfCores ?? 0), 0);
    const logicalCores = list.reduce((sum, item) => sum + Number(item.NumberOfLogicalProcessors ?? 0), 0);
    const maxMhz = Number(first.MaxClockSpeed ?? 0);
    const curMhz = Number(first.CurrentClockSpeed ?? maxMhz);
    return {
      ...base,
      manufacturer: String(first.Manufacturer ?? "").trim(),
      brand: String(first.Name ?? base.brand).trim(),
      speed: curMhz > 0 ? Number((curMhz / 1000).toFixed(2)) : base.speed,
      speedMax: maxMhz > 0 ? Number((maxMhz / 1000).toFixed(2)) : base.speedMax,
      cores: logicalCores || base.cores,
      physicalCores: physicalCores || base.physicalCores,
      processors: list.length || 1,
      socket: String(first.SocketDesignation ?? "")
    };
  } catch {
    return base;
  }
}

/**
 * Collect Windows memory metrics via `node:os`.
 */
export async function getMemoryInfo() {
  return getMemoryFromOs();
}

/**
 * Collect motherboard manufacturer, model, version, and serial via `Win32_BaseBoard`.
 */
export async function getMotherboardInfo() {
  const raw = /** @type {Record<string, unknown> | null} */ (
    await runPowerShellJson(
      "Get-CimInstance -ClassName Win32_BaseBoard | Select-Object -First 1 Manufacturer, Product, Version, SerialNumber"
    )
  );
  return {
    manufacturer: String(raw?.Manufacturer ?? ""),
    model: String(raw?.Product ?? ""),
    version: String(raw?.Version ?? ""),
    serial: String(raw?.SerialNumber ?? ""),
    assetTag: ""
  };
}

/**
 * Collect BIOS/UEFI vendor, version, release date, and serial via `Win32_BIOS`.
 */
export async function getBiosInfo() {
  const raw = /** @type {Record<string, unknown> | null} */ (
    await runPowerShellJson(
      "Get-CimInstance -ClassName Win32_BIOS | Select-Object -First 1 Manufacturer, Name, SMBIOSBIOSVersion, ReleaseDate, SerialNumber"
    )
  );
  return {
    vendor: String(raw?.Manufacturer ?? ""),
    version: String(raw?.SMBIOSBIOSVersion ?? raw?.Name ?? ""),
    releaseDate: raw?.ReleaseDate ? String(raw.ReleaseDate) : "",
    serial: String(raw?.SerialNumber ?? "")
  };
}

/**
 * Collect Windows graphics controllers and monitor displays via CIM.
 */
export async function getGpuInfo() {
  const raw = toArray(
    /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
      await runPowerShellJson(
        "Get-CimInstance -ClassName Win32_VideoController | Select-Object Name, AdapterCompatibility, DriverVersion, AdapterRAM, VideoProcessor, Status, CurrentHorizontalResolution, CurrentVerticalResolution, CurrentRefreshRate"
      )
    )
  );
  const controllers = raw.map((item) => ({
    vendor: String(item.AdapterCompatibility ?? ""),
    model: String(item.Name ?? ""),
    name: String(item.Name ?? ""),
    driverVersion: String(item.DriverVersion ?? ""),
    vram: typeof item.AdapterRAM === "number" && item.AdapterRAM > 0 ? Math.round(item.AdapterRAM / (1024 * 1024)) : null,
    vramDynamic: false
  }));
  const displays = raw
    .filter((item) => item.CurrentHorizontalResolution && item.CurrentVerticalResolution)
    .map((item, idx) => ({
      main: idx === 0,
      model: String(item.Name ?? ""),
      currentResX: Number(item.CurrentHorizontalResolution),
      currentResY: Number(item.CurrentVerticalResolution),
      currentRefreshRate: Number(item.CurrentRefreshRate ?? 0)
    }));
  return { controllers, displays };
}

/**
 * Collect physical disks (`Win32_DiskDrive`) and logical drives (`Win32_LogicalDisk`).
 */
export async function getDiskInfo() {
  const [layoutRaw, fsRaw] = await Promise.all([
    runPowerShellJson(
      "Get-CimInstance -ClassName Win32_DiskDrive | Select-Object DeviceID, Model, Manufacturer, SerialNumber, Size, InterfaceType, MediaType"
    ).catch(() => []),
    runPowerShellJson(
      "Get-CimInstance -ClassName Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object DeviceID, FileSystem, Size, FreeSpace, VolumeName"
    ).catch(() => [])
  ]);

  const layout = toArray(/** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (layoutRaw)).map((d) => ({
    device: String(d.DeviceID ?? ""),
    name: String(d.Model ?? ""),
    vendor: String(d.Manufacturer ?? ""),
    serialNum: String(d.SerialNumber ?? "").trim(),
    size: Number(d.Size ?? 0),
    interfaceType: String(d.InterfaceType ?? ""),
    type: String(d.MediaType ?? "")
  }));

  const filesystems = toArray(/** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (fsRaw)).map((f) => {
    const size = Number(f.Size ?? 0);
    const available = Number(f.FreeSpace ?? 0);
    const used = Math.max(0, size - available);
    return {
      fs: String(f.DeviceID ?? ""),
      mount: String(f.DeviceID ?? ""),
      type: String(f.FileSystem ?? ""),
      size,
      used,
      available,
      use: size > 0 ? Number(((used / size) * 100).toFixed(2)) : 0,
      rw: true
    };
  });

  return { layout, filesystems };
}

/**
 * Collect local network interfaces via `node:os`.
 */
export async function getNetworkInfo() {
  return getNetworkInterfacesFromOs();
}

/**
 * Enumerate present USB devices via `Get-PnpDevice -Class USB`.
 */
export async function getUsbDevices() {
  const raw = toArray(
    /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
      await runPowerShellJson(
        "Get-PnpDevice -Class USB -Status OK -ErrorAction SilentlyContinue | Select-Object FriendlyName, Manufacturer, InstanceId, Status"
      )
    )
  );
  return raw.map((d) => ({
    name: String(d.FriendlyName ?? ""),
    manufacturer: String(d.Manufacturer ?? ""),
    vendor: String(d.Manufacturer ?? ""),
    id: String(d.InstanceId ?? ""),
    type: "usb"
  }));
}

/**
 * Enumerate present PCI/PCIe devices via `Get-PnpDevice`.
 */
export async function getPciDevices() {
  const raw = toArray(
    /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
      await runPowerShellJson(
        "Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like 'PCI*' } | Select-Object FriendlyName, Class, Manufacturer, InstanceId, Status"
      )
    )
  );
  return raw.map((d) => ({
    model: String(d.FriendlyName ?? ""),
    type: String(d.Class ?? ""),
    vendor: String(d.Manufacturer ?? ""),
    bus: String(d.InstanceId ?? "")
  }));
}

/**
 * Read installed applications from Windows Uninstall registry keys.
 */
export async function getInstalledSoftware() {
  const script = [
    "$paths = @(",
    "  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
    "  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
    "  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'",
    ");",
    "Get-ItemProperty -Path $paths -ErrorAction SilentlyContinue |",
    "  Where-Object { $_.DisplayName } |",
    "  Select-Object DisplayName, DisplayVersion, Publisher, InstallDate"
  ].join(" ");
  const raw = toArray(
    /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
      await runPowerShellJson(script, 30_000)
    )
  );
  return raw.map((item) => ({
    name: String(item.DisplayName ?? ""),
    version: String(item.DisplayVersion ?? ""),
    publisher: String(item.Publisher ?? ""),
    installDate: String(item.InstallDate ?? "")
  }));
}

/**
 * Read ACPI thermal zone temperatures in Celsius via `root/WMI`.
 */
export async function getCpuTemperature() {
  const raw = toArray(
    /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
      await runPowerShellJson(
        "Get-CimInstance -Namespace root/WMI -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop | Select-Object CurrentTemperature"
      )
    )
  );
  const temps = raw
    .map((item) => Number(item.CurrentTemperature))
    .filter((t) => Number.isFinite(t) && t > 0)
    .map((t) => Number((t / 10 - 273.15).toFixed(2)));
  if (temps.length === 0) {
    throw new Error("Thermal sensors unavailable (may require administrator privileges or vendor drivers).");
  }
  return {
    main: temps[0],
    cores: temps,
    max: Math.max(...temps)
  };
}

/**
 * Read Windows disk I/O throughput metrics via `Win32_PerfFormattedData_PerfDisk_PhysicalDisk`.
 */
export async function getDiskIO() {
  const raw = /** @type {Record<string, unknown> | null} */ (
    await runPowerShellJson(
      "Get-CimInstance -ClassName Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter \"Name='_Total'\" | Select-Object -First 1 DiskReadsPersec, DiskWritesPersec, DiskReadBytesPersec, DiskWriteBytesPersec"
    )
  );
  return {
    rIO: Number(raw?.DiskReadsPersec ?? 0),
    wIO: Number(raw?.DiskWritesPersec ?? 0),
    rIO_sec: Number(raw?.DiskReadsPersec ?? 0),
    wIO_sec: Number(raw?.DiskWritesPersec ?? 0),
    rWaitPercent: 0,
    wWaitPercent: 0,
    readBytesPerSec: Number(raw?.DiskReadBytesPersec ?? 0),
    writeBytesPerSec: Number(raw?.DiskWriteBytesPersec ?? 0)
  };
}

/**
 * Read per-adapter rx/tx byte counters via `Get-NetAdapterStatistics` and attach per-second rates.
 */
export async function getNetworkStats() {
  const raw = toArray(
    /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
      await runPowerShellJson(
        "Get-NetAdapterStatistics -ErrorAction Stop | Select-Object Name, ReceivedBytes, SentBytes"
      )
    )
  );
  return enrichNetworkStatsWithRates(raw.map((item) => ({
    iface: String(item.Name ?? ""),
    rx_bytes: Number(item.ReceivedBytes ?? 0),
    tx_bytes: Number(item.SentBytes ?? 0)
  })));
}

/**
 * Parse Windows `Win32_Battery` JSON payload into a normalized battery info object.
 * @param {unknown} raw
 */
export function parseWindowsBattery(raw) {
  const list = toArray(/** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (raw));
  if (list.length === 0) {
    return {
      hasBattery: false,
      isCharging: false,
      acConnected: true,
      percent: null,
      status: "no-battery",
      cycleCount: null,
      healthPercent: null,
      batteries: []
    };
  }

  // Win32_Battery.BatteryStatus codes: 2, 6, 7, 8, 9 indicate AC connected; 6-9 indicate charging.
  const chargingCodes = new Set([6, 7, 8, 9]);
  const acCodes = new Set([2, 6, 7, 8, 9]);

  const batteries = list.map((item, idx) => {
    const code = Number(item.BatteryStatus ?? 0);
    const isCharging = chargingCodes.has(code);
    const percent = item.EstimatedChargeRemaining !== undefined && item.EstimatedChargeRemaining !== null
      ? Number(item.EstimatedChargeRemaining)
      : null;
    const status = isCharging ? "charging" : (code === 2 ? "ac" : (code === 1 ? "discharging" : "unknown"));
    const maxCapacity = item.FullChargeCapacity !== undefined && item.FullChargeCapacity !== null
      ? Number(item.FullChargeCapacity)
      : null;
    const designCapacity = item.DesignCapacity !== undefined && item.DesignCapacity !== null
      ? Number(item.DesignCapacity)
      : null;
    const healthPercent = maxCapacity !== null && designCapacity !== null && designCapacity > 0
      ? Number(((maxCapacity / designCapacity) * 100).toFixed(2))
      : null;
    return {
      name: String(item.Name ?? `Battery ${idx + 1}`),
      status,
      isCharging,
      percent: percent !== null && Number.isFinite(percent) ? percent : null,
      cycleCount: null,
      maxCapacity,
      designCapacity,
      currentCapacity: null,
      healthPercent,
      voltage: item.DesignVoltage !== undefined && item.DesignVoltage !== null
        ? Number((Number(item.DesignVoltage) / 1000).toFixed(3))
        : null,
      manufacturer: null,
      model: null
    };
  });

  const primary = batteries[0];
  const acConnected = list.some((item) => acCodes.has(Number(item.BatteryStatus ?? 0)));

  return {
    hasBattery: true,
    isCharging: primary.isCharging,
    acConnected,
    percent: primary.percent,
    status: primary.status,
    cycleCount: null,
    healthPercent: primary.healthPercent,
    batteries
  };
}

/**
 * Collect Windows battery status and charge percentage via `Win32_Battery`.
 */
export async function getBatteryInfo() {
  const raw = await runPowerShellJson(
    "Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object Name, BatteryStatus, EstimatedChargeRemaining, DesignCapacity, FullChargeCapacity, DesignVoltage"
  );
  return parseWindowsBattery(raw);
}

/**
 * Parse Windows `Get-Process` JSON payload into normalized process records.
 * @param {unknown} raw
 * @param {number} [totalMemBytes]
 */
export function parseWindowsProcesses(raw, totalMemBytes = os.totalmem()) {
  const list = toArray(/** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (raw));
  return list.map((item) => {
    const memoryBytes = Number(item.WorkingSet64 ?? 0);
    const memPercent = totalMemBytes > 0 && Number.isFinite(memoryBytes)
      ? Number(((memoryBytes / totalMemBytes) * 100).toFixed(2))
      : 0;
    return {
      pid: Number(item.Id ?? 0),
      ppid: 0,
      cpuPercent: Number(item.CPU ?? 0),
      memPercent,
      memoryBytes,
      state: "running",
      user: "",
      name: String(item.ProcessName ?? "")
    };
  });
}

/**
 * List running Windows processes via `Get-Process`.
 */
export async function getProcesses() {
  const raw = await runPowerShellJson(
    "Get-Process -ErrorAction SilentlyContinue | Select-Object Id, ProcessName, CPU, WorkingSet64"
  );
  return parseWindowsProcesses(raw);
}
