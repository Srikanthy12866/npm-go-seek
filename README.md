# Go-Seek

Go-Seek is a JavaScript library for collecting operating-system and hardware information from Node.js and Electron applications, with a limited browser adapter.

> **Release:** `v1.0.0`  
> **Runtime:** Node.js 20+ / Electron main process  
> **Platforms:** Windows, Linux and macOS (individual fields depend on OS, hardware, drivers and permissions).

## Note to Users:
Go-Seek uses system build-in APIs and some parameters are are OS dependant. If any parameters are missing and sources are already present, please share the parameter name, OS , hardware details to srikanthy12866@gmail.com to verify the bug/issue.

## Installation

```bash
npm install go-seek
```

## Quick start — Node.js / Electron main process

```js
import { createGoSeek } from "go-seek";

const goSeek = createGoSeek();

try {
  const snapshot = await goSeek.getSnapshot();
  console.dir(snapshot, { depth: null });

  const cpu = await goSeek.getCpuInfo();
  console.log(cpu);

  const capabilities = await goSeek.getCapabilities();
  console.log(capabilities);
} finally {
  goSeek.dispose();
}
```

Use Go-Seek in Node.js or in the Electron main/utility process. Do not enable Node integration in an Electron renderer to access host information.

---

# API reference

This section documents the fields returned by each public Go-Seek function in release `0.1.3`.

## Important notes about returned data

- Go-Seek now uses **zero runtime npm dependencies** — all collectors run on Node.js built-ins (`node:os`, `node:fs`, `node:child_process`) and native OS interfaces (Windows WMI/CIM/Registry, Linux `/proc`, `/sys`, `/etc`, `/var/lib/dpkg/status`, macOS `sw_vers`, `sysctl`, `system_profiler`).
- A field can be absent, empty, `null`, or unavailable when the operating system, hardware, driver, permissions, or optional tooling does not provide it.
- Unless noted otherwise, individual `get...` methods return the collector result directly. `getSnapshot()`, `getElevatedSnapshot()`, and `getMetrics()` wrap each result in an availability envelope.
- Byte values are bytes unless stated otherwise. CPU speeds are GHz; GPU VRAM is MB; temperatures are Celsius.

## 1. Static system information

### `getSystemInfo()`

Calls `systeminformation.osInfo()`. This method returns operating-system information; it does **not** return the machine manufacturer/model from `systeminformation.system()`.

| Field | Type | Description |
|---|---|---|
| `platform` | string | Operating-system platform identifier, such as `linux`, `darwin`, or `win32`. |
| `distro` | string | Distribution or OS product name, such as Ubuntu, Fedora, macOS, or Windows. |
| `release` | string | OS release/version. |
| `codename` | string | OS release codename, when available. |
| `kernel` | string | Kernel release. |
| `arch` | string | OS architecture, such as `x64` or `arm64`. |
| `hostname` | string | Machine hostname. |
| `fqdn` | string | Fully qualified domain name. |
| `codepage` | string | OS code page / build-related value, depending on platform. |
| `logofile` | string | OS logo identifier, where available. |
| `serial` | string | OS/host serial identifier, where supported. Treat as sensitive. |
| `build` | string | OS build identifier. |
| `servicepack` | string | Windows service-pack value, where applicable. |
| `uefi` | boolean | Whether the OS booted using UEFI, where detectable. |
| `hypervisor` | string | Hyper-V detection information on supported Windows systems. |
| `remoteSession` | boolean | Indicates a remote Windows session, where available. |
| `displayServer` | string | Display server/session type, where available. |
| `awake` | boolean | Whether the system is fully awake, where supported. |
| `hwAcceleration` | string[] | Available hardware-acceleration / compute layers, where supported. |

### `getCpuInfo()`

Calls `systeminformation.cpu()`.

| Field | Type | Description |
|---|---|---|
| `manufacturer` | string | CPU manufacturer, for example Intel or AMD. |
| `brand` | string | CPU brand/model name. |
| `vendor` | string | CPU vendor identifier. |
| `family` | string | CPU family identifier. |
| `model` | string | CPU model identifier. |
| `stepping` | string | CPU stepping identifier. |
| `revision` | string | CPU revision, where available. |
| `voltage` | string / number | CPU voltage, where supported. |
| `speed` | number | Reported CPU speed in GHz. |
| `speedMin` | number | Minimum CPU speed in GHz, where available. |
| `speedMax` | number | Maximum CPU speed in GHz, where available. |
| `governor` | string | CPU frequency governor, mainly on Linux. |
| `cores` | number | Logical CPU core count. |
| `physicalCores` | number | Physical core count. |
| `performanceCores` | number | Performance-core count on supported hybrid CPUs. |
| `efficiencyCores` | number | Efficiency-core count on supported hybrid CPUs. |
| `processors` | number | Processor/package count. |
| `socket` | string | CPU socket type, where detectable. |
| `flags` | string | CPU instruction/feature flags. |
| `virtualization` | boolean | Whether CPU virtualization support is detected. |
| `cache` | object | CPU cache sizes. |
| `cache.l1d` | number | L1 data cache size in bytes. |
| `cache.l1i` | number | L1 instruction cache size in bytes. |
| `cache.l2` | number | L2 cache size in bytes. |
| `cache.l3` | number | L3 cache size in bytes. |

### `getMemoryInfo()`

Calls `systeminformation.mem()`. This reports system-wide memory usage; it does **not** currently return individual RAM/DIMM module details.

| Field | Type | Description |
|---|---|---|
| `total` | number | Total physical memory in bytes. |
| `free` | number | Currently free memory in bytes. |
| `used` | number | Memory reported as used, in bytes. |
| `active` | number | Actively used memory in bytes. |
| `available` | number | Memory estimated to be available to applications, in bytes. |
| `buffcache` | number | Buffer/cache memory in bytes, where supported. |
| `buffers` | number | Buffer memory in bytes, where supported. |
| `cached` | number | Cached memory in bytes, where supported. |
| `slab` | number | Kernel slab memory in bytes, where supported. |
| `reclaimable` | number | Reclaimable memory in bytes, where supported. |
| `writeback` | number | Memory currently being written back, where supported. |
| `dirty` | number | Dirty memory, where supported. |
| `swaptotal` | number | Total swap space in bytes. |
| `swapused` | number | Used swap space in bytes. |
| `swapfree` | number | Free swap space in bytes. |

### `getMotherboardInfo()`

Calls `systeminformation.baseboard()`.

| Field | Type | Description |
|---|---|---|
| `manufacturer` | string | Motherboard/baseboard manufacturer. |
| `model` | string | Motherboard model/product name. |
| `version` | string | Board version. |
| `serial` | string | Board serial number, if available. Treat as sensitive. |
| `assetTag` | string | Asset tag, if available. |
| `memMax` | number | Maximum supported memory capacity in bytes, where available. |
| `memSlots` | number | Number of memory slots, where available. |

### `getBiosInfo()`

Calls `systeminformation.bios()`.

| Field | Type | Description |
|---|---|---|
| `vendor` | string | BIOS/firmware vendor. |
| `version` | string | BIOS/firmware version. |
| `releaseDate` | string | BIOS release date, where available. |
| `revision` | string | BIOS revision, where available. |
| `serial` | string | BIOS serial value, where available. Treat as sensitive. |
| `language` | string | BIOS language, where supported. |
| `features` | string[] | BIOS/firmware feature list, where supported. |
| `iBridge` | object | Apple iBridge/security-chip information, on supported Mac systems. |

### `getGpuInfo()`

Calls `systeminformation.gpu()` and `systeminformation.displays()` concurrently and returns `{ controllers, displays }` (preserving the legacy shape without using the deprecated `graphics()` wrapper).

**Controller fields — `controllers[]`:**

| Field | Type | Description |
|---|---|---|
| `vendor` | string | GPU/chip vendor. |
| `subVendor` | string | GPU subsystem vendor, where available. |
| `vendorId` | string | Vendor identifier, where available. |
| `model` | string | Graphics controller model. |
| `name` | string | GPU name, where supplied by optional tooling. |
| `deviceId` | string | GPU device identifier, where available. |
| `subDeviceId` | string | Subsystem device identifier, where available. |
| `bus` | string | Bus type, such as PCIe or built-in. |
| `busAddress` | string | PCI bus address, where available. |
| `pciBus` | string | PCI bus identifier from optional tooling, where available. |
| `pciID` | string | PCI identifier, where supplied by the platform collector. |
| `vram` | number | Video memory size in MB; may be `null` for shared-memory GPUs. |
| `vramDynamic` | boolean | Whether graphics memory is dynamically allocated/shared. |
| `memoryTotal` | number | GPU memory total, where optional tooling reports it. |
| `memoryUsed` | number | GPU memory in use, where optional tooling reports it. |
| `memoryFree` | number | GPU memory free, where optional tooling reports it. |
| `utilizationGpu` | number | GPU utilization, where supported by driver/tooling. |
| `utilizationMemory` | number | GPU memory utilization, where supported. |
| `temperatureGpu` | number | GPU temperature in Celsius, where supported. |
| `temperatureMemory` | number | GPU memory temperature in Celsius, where supported. |
| `fanSpeed` | number | GPU fan speed, where optional tooling reports it. |
| `powerDraw` | number | GPU power draw, where supported. |
| `powerLimit` | number | GPU power limit, where supported. |
| `clockCore` | number | GPU core clock, where supported. |
| `clockMemory` | number | GPU memory clock, where supported. |
| `driverVersion` | string | Graphics driver version, where available. |
| `external` | boolean | Whether the GPU is external, on supported macOS systems. |
| `cores` | number | GPU core count, on supported Apple silicon systems. |
| `metalVersion` | string | Metal version, on supported macOS systems. |

**Display fields — `displays[]`:**

| Field | Type | Description |
|---|---|---|
| `vendor` | string | Display vendor. |
| `vendorId` | string | Display vendor identifier, where available. |
| `deviceName` | string | OS display-device name, where available. |
| `model` | string | Monitor/display model. |
| `productionYear` | number | Display production year, where available. |
| `serial` | string | Display serial number, where available. Treat as sensitive. |
| `displayId` | string | Display identifier, where available. |
| `main` | boolean | Whether this is the primary display. |
| `mirror` | boolean | Whether the display is mirrored/duplicated, where available. |
| `builtin` | boolean | Whether the display is built into the device. |
| `connection` | string | Connection type, such as HDMI, DisplayPort, or Internal. |
| `sizeX` / `sizeY` | number | Physical display dimensions in millimetres. |
| `pixelDepth` | number | Display colour depth in bits. |
| `resolutionX` / `resolutionY` | number | Display's reported resolution in pixels. |
| `currentResX` / `currentResY` | number | Current resolution in pixels. |
| `positionX` / `positionY` | number | Display position in the desktop coordinate space. |
| `workAreaResolutionX` / `workAreaResolutionY` | number | Usable work-area resolution, where available. |
| `workAreaPositionX` / `workAreaPositionY` | number | Usable work-area origin, where available. |
| `currentRefreshRate` | number | Current display refresh rate, where available. |
| `scale` | number | Display scaling factor, where available. |
| `gpu` | string | GPU model driving this display, on supported platforms. |
| `gpuBusAddress` | string | Bus address of the GPU driving this display, where available. |

### `getDiskInfo()`

Combines `systeminformation.diskLayout()` and `systeminformation.fsSize()`. The returned object has two properties: `layout` and `filesystems`.

**Physical disk fields — `layout[]`:**

| Field | Type | Description |
|---|---|---|
| `device` | string | Physical disk device path/name. |
| `type` | string | Disk type, for example HDD, SSD, or NVMe. |
| `name` | string | Disk model/name. |
| `vendor` | string | Disk manufacturer/vendor, where available. |
| `size` | number | Physical disk capacity in bytes. |
| `totalCylinders` | number | Total cylinders, where reported. |
| `totalHeads` | number | Total heads, where reported. |
| `totalTracks` | number | Total tracks, where reported. |
| `totalSectors` | number | Total sectors, where reported. |
| `tracksPerCylinder` | number | Tracks per cylinder, where reported. |
| `sectorsPerTrack` | number | Sectors per track, where reported. |
| `bytesPerSector` | number | Bytes per sector, where reported. |
| `firmwareRevision` | string | Disk firmware revision. |
| `serialNum` | string | Disk serial number, where available. Treat as sensitive. |
| `interfaceType` | string | Interface type, such as SATA or PCIe. |
| `smartStatus` | string | S.M.A.R.T. status, where supported. |
| `temperature` | number | Disk temperature in Celsius, where supported. |
| `smartData` | object | Raw S.M.A.R.T. data, when supported and available. |

**Mounted filesystem fields — `filesystems[]`:**

| Field | Type | Description |
|---|---|---|
| `fs` | string | Filesystem/device name. |
| `type` | string | Filesystem type, such as ext4 or NTFS. |
| `size` | number | Filesystem capacity in bytes. |
| `used` | number | Used space in bytes. |
| `available` | number | Available space in bytes. |
| `use` | number | Percentage of filesystem space used. |
| `mount` | string | Mount point. |
| `rw` | boolean | Whether the filesystem is mounted read/write. |

### `getNetworkInfo()`

Calls `systeminformation.networkInterfaces()`. It returns an array of detected network interfaces.

| Field | Type | Description |
|---|---|---|
| `iface` | string | Interface identifier. |
| `ifaceName` | string | OS interface name. |
| `vendor` | string | Adapter vendor, where available. |
| `model` | string | Adapter model, where available. |
| `default` | boolean | Whether this is the default interface. |
| `ip4` | string | IPv4 address. |
| `ip4subnet` | string | IPv4 subnet mask. |
| `ip6` | string | IPv6 address. |
| `ip6subnet` | string | IPv6 subnet mask. |
| `gateway` | string | Default gateway for the interface, where available. |
| `mac` | string | MAC address. Treat as sensitive. |
| `internal` | boolean | Whether the interface is internal/loopback. |
| `virtual` | boolean | Whether the interface is virtual. |
| `operstate` | string | Operational state, such as up or down. |
| `type` | string | Interface type, such as wired or wireless. |
| `duplex` | string | Duplex mode, such as full or half. |
| `mtu` | number | Maximum transmission unit in bytes. |
| `speed` | number | Link speed in Mbit/s. |
| `dhcp` | boolean | Whether the IP address is obtained through DHCP, where available. |
| `dnsSuffix` | string | DNS suffix, where available. |
| `ieee8021xAuth` | string | IEEE 802.1X authentication information, where available. |
| `ieee8021xState` | string | IEEE 802.1X state, where available. |
| `carrierChanges` | number | Link carrier up/down change count, where supported. |

### `getUsbDevices()`

Calls `systeminformation.usb()`. Returns an array of detected USB devices.

| Field | Type | Description |
|---|---|---|
| `bus` | number | USB bus number, where available. |
| `deviceId` | number | Device address/ID on the bus, where available. |
| `id` | string | USB vendor:product identifier, where available. |
| `name` | string | Device name/description. |
| `type` | string | Device category, such as hub, keyboard, or mouse. |
| `removable` | boolean / null | Whether the device is removable, where supported. |
| `vendor` | string | Vendor name. |
| `manufacturer` | string | Manufacturer string. |
| `maxPower` | string | Reported maximum power, where available. |
| `serialNumber` | string / null | USB serial number, where available. Treat as sensitive. |

### `getPciDevices()`

Calls `systeminformation.pci()`. Returns an array of detected PCI devices.

| Field | Type | Description |
|---|---|---|
| `slot` | string | PCI slot name, where available. |
| `bus` | string | PCI bus address. |
| `type` | string | PCI device class, such as VGA-compatible controller. |
| `vendor` | string | Vendor name, where available. |
| `vendorId` | string | PCI vendor identifier. |
| `model` | string | Device model/name. |
| `deviceId` | string | PCI device identifier. |
| `subVendorId` | string | Subsystem vendor identifier. |
| `subDeviceId` | string | Subsystem device identifier. |
| `revision` | string | PCI revision. |
| `driver` | string | Kernel driver/service in use, where available. |

### `getInstalledSoftware()`

Returns installed applications/packages using native OS sources (Windows Uninstall Registry keys, Linux `/var/lib/dpkg/status`, macOS `system_profiler SPApplicationsDataType -json`).

This section is **opt-in** in `getSnapshot({ sections: ["software"] })` so default `getSnapshot()` calls stay fast.

## 2. Dynamic metrics — `getMetrics()`

The current implementation collects six metric groups concurrently. Each group is returned as an availability envelope:

- Success: `{ available: true, data: <collector result> }`
- Failure/unavailable: `{ available: false, error: "<reason>" }`

### `cpu` — CPU load

Calls `systeminformation.cpuCurrentLoad()`.

| Field | Type | Description |
|---|---|---|
| `avgLoad` | number | Average CPU load value. |
| `currentLoad` | number | Total CPU load percentage. |
| `currentLoadUser` | number | User-space CPU load percentage. |
| `currentLoadSystem` | number | System/kernel CPU load percentage. |
| `currentLoadNice` | number | Nice-priority CPU load percentage. |
| `currentLoadIdle` | number | Idle CPU percentage. |
| `currentLoadIowait` | number | I/O-wait percentage, primarily Linux. |
| `currentLoadIrq` | number | Hardware-interrupt CPU percentage. |
| `currentLoadSteal` | number | CPU time stolen by the hypervisor, where available. |
| `rawCurrentLoad` and related `rawCurrentLoad...` fields | number | Raw CPU tick/load counters supplied by the collector. |
| `cpus[]` | array | Per-CPU/core load values. |
| `cpus[].load` | number | Total load percentage for that CPU/core. |
| `cpus[].loadUser` / `loadSystem` / `loadNice` / `loadIdle` | number | Per-CPU load breakdown. |
| `cpus[].loadIrq` / `loadSteal` / `loadGuest` | number | Additional per-CPU load categories, where available. |
| `cpus[].rawLoad...` | number | Raw per-CPU counters, where supplied. |
| `cpus[].coreId` / `socketId` | number | Core and socket identifiers, where supplied. |

Load values are percentages. A single initial sample can reflect CPU time since boot; meaningful interval-based values require repeated calls.

### `memory` — memory usage

Calls `systeminformation.mem()`. It uses the same fields listed under [getMemoryInfo()](#getmemoryinfo).

### `cpuFrequency` — current CPU frequency

Calls `systeminformation.cpuCurrentSpeed()`.

| Field | Type | Description |
|---|---|---|
| `avg` | number | Average CPU frequency across cores, in GHz. |
| `min` | number | Minimum current core frequency, in GHz. |
| `max` | number | Maximum current core frequency, in GHz. |
| `cores` | number[] | Current frequency per core, in GHz. |

### `cpuTemperature` — CPU temperature

Calls `systeminformation.cpuTemperature()`.

| Field | Type | Description |
|---|---|---|
| `main` | number | Main/average CPU temperature in Celsius. |
| `cores` | number[] | Per-core temperatures in Celsius. |
| `max` | number | Highest reported CPU temperature in Celsius. |
| `socket` | number[] | Per-socket temperatures in Celsius, where supported. |
| `chipset` | number | Chipset temperature in Celsius, where supported. |

Temperature readings depend on sensors, drivers, optional tools and OS support. macOS may require the optional `macos-smc` package on Apple Silicon; temperature values can otherwise be unavailable.

### `diskIO` — disk I/O

Calls `systeminformation.disksIO()`.

| Field | Type | Description |
|---|---|---|
| `rIO` | number | Total read I/O operations. |
| `wIO` | number | Total write I/O operations. |
| `tIO` | number | Total read + write I/O operations. |
| `rIO_sec` | number / null | Read I/O operations per second (IOPS), not bytes/s. |
| `wIO_sec` | number / null | Write I/O operations per second (IOPS), not bytes/s. |
| `tIO_sec` | number / null | Total I/O operations per second (IOPS). |
| `rWaitTime` | number / null | Read request wait time in milliseconds over the last interval. |
| `wWaitTime` | number / null | Write request wait time in milliseconds over the last interval. |
| `tWaitTime` | number / null | Total request wait time in milliseconds over the last interval. |
| `rWaitPercent` | number | Read request wait-time percentage, where supported. |
| `wWaitPercent` | number | Write request wait-time percentage, where supported. |
| `tWaitPercent` | number | Total request wait-time percentage, where supported. |
| `ms` | number | Measurement interval in milliseconds. |

The first call may return `null` for interval-based rate/wait values because there is no previous sample.

### `network` — network traffic

Calls `systeminformation.networkStats()`. The call currently uses the dependency default interface selection (first external interface unless the dependency chooses otherwise).

| Field | Type | Description |
|---|---|---|
| `iface` | string | Network interface name. |
| `operstate` | string | Interface operational state. |
| `rx_bytes` | number | Bytes received since boot/counter start. |
| `rx_packets` | number | Packets received. |
| `rx_dropped` | number | Received packets dropped. |
| `rx_errors` | number | Receive errors. |
| `tx_bytes` | number | Bytes transmitted since boot/counter start. |
| `tx_packets` | number | Packets transmitted. |
| `tx_dropped` | number | Transmitted packets dropped. |
| `tx_errors` | number | Transmit errors. |
| `rx_sec` | number / null | Receive throughput in bytes per second. |
| `tx_sec` | number / null | Transmit throughput in bytes per second. |
| `ms` | number | Time interval used to calculate per-second rates. |

Network throughput rates need at least two samples. The first sample can have null rates.

### Metrics metadata

| Field | Type | Description |
|---|---|---|
| `metadata.collectedAt` | string | ISO-8601 timestamp when the metric collection completed. |

---

## 3. Snapshot collection — `getSnapshot(options?)`

Collects one or more static sections concurrently.

### Input options

| Parameter | Type | Default | Description |
|---|---|---|---|
| `options.sections` | string[] | All available sections | Selects sections to collect. |

Allowed section names:

| Section name | Data returned by |
|---|---|
| `system` | `getSystemInfo()` |
| `cpu` | `getCpuInfo()` |
| `memory` | `getMemoryInfo()` |
| `motherboard` | `getMotherboardInfo()` |
| `bios` | `getBiosInfo()` |
| `gpu` | `getGpuInfo()` |
| `disks` | `getDiskInfo()` |
| `network` | `getNetworkInfo()` |
| `usb` | `getUsbDevices()` |
| `pci` | `getPciDevices()` |
| `software` *(opt-in)* | `getInstalledSoftware()` |

### Snapshot response shape

| Field | Type | Description |
|---|---|---|
| `<section>.available` | boolean | Whether that collector completed successfully. |
| `<section>.data` | object / array | Raw result from the relevant collector, when successful. |
| `<section>.error` | string | Error message, when that collector failed. |
| `metadata.collectedAt` | string | ISO-8601 collection timestamp. |
| `metadata.runtime` | string | Runtime label; `node` for this host adapter. |
| `metadata.platform` | string | Node platform identifier, such as `linux`, `win32`, or `darwin`. |
| `metadata.architecture` | string | Node architecture, such as `x64` or `arm64`. |

Example:

```js
const snapshot = await goSeek.getSnapshot({
  sections: ["system", "cpu", "memory"]
});

console.log(snapshot.system.data);
console.log(snapshot.cpu.data);
console.log(snapshot.metadata);
```

Unknown section names are represented as failed section entries in the snapshot rather than aborting the other selected collectors.

## 3a. Opt-in elevated snapshot — `getElevatedSnapshot(options?)`

> [!TIP]
> **NEW:** Opt-in elevated hardware, firmware, and system snapshot collection using native OS permission prompts, with zero new npm dependencies.

Some hardware, firmware, and sensor fields (such as BIOS/motherboard serial numbers, DIMM details, or CPU thermal zones) require administrator/root privileges on desktop OSes. Go-Seek **never** requests elevated permissions during `npm install`, on import, or during normal collector calls.

`getElevatedSnapshot(options?)` provides an explicit, opt-in way to ask the user for one-time access using the operating system's native elevation prompt. Results are cached in memory per requested section set so you can fetch static inventory once without prompting again.

```diff
+ NEW API:    goSeek.getElevatedSnapshot(options?)
+ NEW API:    goSeek.clearElevatedCache()
+ NEW EXPORT: ELEVATED_SECTIONS
+ NEW FIELD:  capabilities.elevatedSnapshot
+ NEW FIELD:  metadata.elevated (always true on elevated snapshots)
+ NEW TYPE:   ElevatedSnapshotOptions
+ NEW CODES:  GoSeekError -> "PERMISSION_DENIED" | "UNSUPPORTED_PLATFORM" | "ELEVATED_COLLECTION_FAILED"
```

> [!IMPORTANT]
> Even with elevated privileges, some fields (especially thermal sensors inside VMs/containers or unsupported hardware) can still be unavailable. Not supported in browsers.

### Input options

| Parameter | Type | Default | Description |
|---|---|---|---|
| `options.sections` | string[] | `ELEVATED_SECTIONS` | Subset of elevated sections to collect. |
| `options.confirm` | `() => boolean \| Promise<boolean>` | `undefined` | Optional consent hook called *before* launching the OS prompt. Return `false` to abort with `PERMISSION_DENIED`. |
| `options.reason` | string | Default message | Custom prompt text shown by OS dialogs that support it (macOS `osascript`). |
| `options.timeout` | number | `120000` | Timeout in milliseconds for the elevated collection command. |
| `options.cache` | boolean | `true` | Cache the result in memory keyed by the sorted section list. |
| `options.forceRefresh` | boolean | `false` | Bypass the in-memory cache and collect again. |

Available elevated section names (also exported as `ELEVATED_SECTIONS`):

`system`, `bios`, `motherboard`, `cpu`, `memory`, `gpu`, `disks`, `usb`, `pci`, `thermal`

### How each platform asks for access

If the current process is already running as Administrator/root, no prompt is shown.

| Platform | Elevation mechanism | Data sources used |
|---|---|---|
| Windows (`win32`) | UAC prompt (`Start-Process -Verb RunAs`) | Read-only PowerShell CIM (`Get-CimInstance`, `Get-PnpDevice`) |
| macOS (`darwin`) | Native admin dialog (`osascript` `with administrator privileges`) | `sw_vers`, `sysctl`, `system_profiler`, best-effort `powermetrics` |
| Linux (`linux`) | `pkexec` (when GUI is available), falling back to `sudo` (interactive TTY or `sudo -n`) | `/etc/os-release`, `/sys/class/dmi/id`, `/proc/cpuinfo`, `dmidecode`/`/proc/meminfo`, `lspci` (fallback: `/sys/bus/pci/devices`), `lsblk` (fallback: `/sys/block` + `/proc/partitions`), `lsusb` (fallback: `/sys/bus/usb/devices`), `/sys/class/thermal` + `/sys/class/hwmon` |

Temporary scripts and output files are created in a private temp directory and deleted in a `finally` block. Go-Seek does not store credentials, create background services, or permanently alter system permissions.

### Response shape

Uses the same availability envelope as `getSnapshot()`:

| Field | Type | Description |
|---|---|---|
| `<section>.available` | boolean | Whether that section was collected successfully. |
| `<section>.data` | object / array / string | Collected data for that section, when available. |
| `<section>.error` | string | Reason the section was unavailable, when failed. |
| `metadata.collectedAt` | string | ISO-8601 collection timestamp. |
| `metadata.runtime` | string | `node` or `electron`. |
| `metadata.platform` | string | `win32`, `darwin`, or `linux`. |
| `metadata.architecture` | string | Node architecture, such as `x64` or `arm64`. |
| `metadata.elevated` | boolean | Always `true` for elevated snapshots. |

### Accessible parameters by elevated section

```diff
+ system       Windows: caption, version, buildNumber, osArchitecture, hostname, manufacturer, model, lastBootUpTime
+              Linux:   /etc/os-release key/values + uname
+              macOS:   sw_vers key/values + model
+
+ bios         Windows: Manufacturer, Name, SMBIOSBIOSVersion, SerialNumber, ReleaseDate
+              Linux:   bios_vendor, bios_version, bios_date, bios_release
+              macOS:   SPHardwareDataType JSON
+
+ motherboard  Windows: Manufacturer, Product, Version, SerialNumber
+              Linux:   board_vendor, board_name, board_version, board_serial, board_asset_tag, product_name, product_serial, product_uuid
+              macOS:   SPHardwareDataType JSON
+
+ cpu          Windows: Name, Manufacturer, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed, CurrentClockSpeed, ProcessorId
+              Linux:   /proc/cpuinfo
+              macOS:   brand, physicalCores, logicalCores
+
+ memory       Windows: Manufacturer, PartNumber, SerialNumber, Capacity, Speed, DeviceLocator
+              Linux:   dmidecode -t memory (fallback: /proc/meminfo)
+              macOS:   SPMemoryDataType JSON
+
+ gpu          Windows: Name, AdapterCompatibility, DriverVersion, AdapterRAM, VideoProcessor, Status
+              Linux:   lspci -mm (VGA/3D/Display)
+              macOS:   SPDisplaysDataType JSON
+
+ disks        Windows: Model, Manufacturer, SerialNumber, Size, InterfaceType, MediaType
+              Linux:   lsblk -J (NAME, SIZE, MODEL, SERIAL, TYPE, MOUNTPOINT, TRAN) or /proc/partitions
+              macOS:   SPStorageDataType JSON
+
+ usb          Windows: FriendlyName, Manufacturer, InstanceId, Status
+              Linux:   lsusb
+              macOS:   SPUSBDataType JSON
+
+ pci          Windows: FriendlyName, Class, Manufacturer, InstanceId, Status
+              Linux:   lspci -mm
+              macOS:   SPPCIDataType JSON
+
+ thermal      Windows: instanceName, temperatureC
+              Linux:   /sys/class/thermal/thermal_zone* type/temp
+              macOS:   powermetrics --samplers thermal (best-effort)
```

### Error codes (`GoSeekError` / `createGoSeekError` / `isGoSeekError`)

`GoSeekError` is a function-based error factory/constructor (also exported as `createGoSeekError`) with a type guard `isGoSeekError(error)` and full `instanceof GoSeekError` support.

| `error.code` | Cause |
|---|---|
| `PERMISSION_DENIED` | `confirm()` returned `false`, the user cancelled the OS prompt, or the user lacks admin/sudo rights. |
| `UNSUPPORTED_PLATFORM` | Called on a platform other than `win32`, `darwin`, or `linux`. |
| `ELEVATED_COLLECTION_FAILED` | The elevated command failed unexpectedly or timed out. |

### Example

```js
import { createGoSeek, GoSeekError, ELEVATED_SECTIONS } from "go-seek";

const goSeek = createGoSeek();

try {
  const snapshot = await goSeek.getElevatedSnapshot({
    sections: ["bios", "motherboard", "memory", "disks", "thermal"],
    // Optional: ask in your own CLI or app UI before showing the OS prompt
    confirm: async () => true,
    reason: "Allow Go-Seek one-time access to read hardware and firmware details."
  });

  console.log(snapshot.bios);
  console.log(snapshot.motherboard);
  console.log(snapshot.metadata); // { ..., elevated: true }

  // Subsequent calls with the same sections return the cached result
  const cached = await goSeek.getElevatedSnapshot({
    sections: ["bios", "motherboard", "memory", "disks", "thermal"]
  });

  // Clear cache when you want to prompt and re-read
  goSeek.clearElevatedCache();
  console.log("Supported elevated sections:", ELEVATED_SECTIONS);
} catch (error) {
  if (error instanceof GoSeekError && error.code === "PERMISSION_DENIED") {
    console.log("User declined or does not have elevated permissions.");
  } else {
    throw error;
  }
} finally {
  goSeek.dispose();
}
```

## 4. Capability detection — `getCapabilities()`

Returns what the current Node/Electron adapter is configured to collect. It is not a guarantee that every field is supported by the hardware or OS.

| Field | Type | Description |
|---|---|---|
| `runtime` | string | `node` or `electron`. |
| `platform` | string | Node platform identifier. |
| `architecture` | string | Node architecture identifier. |
| `sections` | string[] | Available default static section names. |
| `optionalSections` | string[] | Opt-in section names (currently `["software"]`). |
| `metrics` | string[] | Available dynamic metric group names. |
| `elevatedSnapshot` | boolean | Whether `getElevatedSnapshot()` is supported on the current OS (`win32`, `darwin`, or `linux`). |
| `notes` | string[] | Runtime/platform availability cautions. |

## 5. Monitoring — `startMonitoring(options?)`

Starts periodic calls to `getMetrics()` and returns a function-based `GoSeekMonitor` event emitter (you can also construct one directly with `createGoSeekMonitor(options?)` or `GoSeekMonitor(options?)`).

### Options

| Parameter | Type | Default | Validation / Description |
|---|---|---|---|
| `interval` | number | `2000` | Polling interval in milliseconds. Must be at least 500 ms. |

### Monitor properties and methods

| Member | Type | Description |
|---|---|---|
| `running` | boolean | Read-only flag indicating whether monitoring is active. |
| `start()` | method | Starts the monitor; returns the monitor instance. |
| `stop()` | method | Stops the timer; returns the monitor instance. |
| `dispose()` | method | Stops the monitor and removes all event listeners. |

### Monitor events

| Event | Payload | Description |
|---|---|---|
| `metrics` | Metrics object | Emitted after a successful metrics collection. |
| `error` | Error | Emitted for an unexpected monitoring error. Individual collector failures normally appear inside metric availability envelopes. |
| `started` | `{ interval: number }` | Emitted when monitoring starts. |
| `stopped` | none | Emitted when monitoring stops. |

Example:

```js
const monitor = goSeek.startMonitoring({ interval: 2000 });

monitor.on("metrics", (metrics) => {
  console.log(metrics.cpu);
  console.log(metrics.memory);
});

monitor.on("error", (error) => {
  console.error("Monitoring error:", error);
});

// Stop when no longer needed
monitor.stop();
```

A collection cycle is skipped if the previous cycle is still running; this prevents overlapping metric requests.

## 6. Network information & diagnostics APIs

Available both as methods on `createGoSeek()` and as standalone named exports from `"go-seek"` (zero runtime dependencies, cross-platform across Linux, Windows, macOS, and Electron):

| Category | Functions | Description |
|---|---|---|
| Basic & IP | `getBasicNetworkInfo()`, `getIpAddresses(options?)` | Hostname, OS, arch, network interfaces, MAC addresses, IPv4 & IPv6 addresses, subnet mask, CIDR, family, internal flag, and IPv6 `scopeid`. |
| DNS | `lookupDns(host, options?)`, `getDnsRecords(host, options?)`, `reverseDnsLookup(ip)`, `getDnsServers()` | OS DNS lookup, `A`/`AAAA`/`MX`/`TXT`/`NS`/`CNAME`/`SOA`/`SRV` records with per-record failure isolation, reverse PTR lookup, and configured DNS servers. |
| Connectivity | `checkTcpConnectivity(options)`, `checkPortAccessibility(host, port, options?)`, `checkHttpConnectivity(options)`, `checkHttpsConnectivity(options)` | TCP/HTTP/HTTPS reachability, remote port checks, timeout handling, connection status (`reachable` / `timeout` / `unreachable`), and latency in milliseconds. |
| Public network | `getPublicIp(options?)`, `getPublicNetworkInfo(options?)` | Opt-in outbound lookups (via Node's built-in `fetch`, configurable endpoints) for Public IPv4, Public IPv6, geolocation, ISP, ASN, and country. |
| Advanced network | `getAdvancedNetworkInfo({ mode?, sections? })`, `getDefaultGateway()`, `getRoutingTable()`, `getDnsConfig()`, `getWifiInfo()`, `getLinkSpeeds()`, `getNetworkAdapters()`, `getActiveConnections()`, `getListeningPorts()`, `getFirewallRules()` | Default gateway, routing table, DNS config/search domains, Wi-Fi SSID/signal/link speed, Ethernet link speed, adapter manufacturer/driver, stats, active connections, listening ports, and best-effort firewall rules. `mode: "basic"` (default) runs without admin permissions; `mode: "advanced"` includes permission-dependent sections (such as `firewall`) without prompting for user approval. |

```js
import { createGoSeek } from "go-seek";

const goSeek = createGoSeek();
const ips = goSeek.getIpAddresses({ includeInternal: false });
const dns = await goSeek.getDnsRecords("example.com", { types: ["A", "AAAA", "MX"] });
const tcp = await goSeek.checkTcpConnectivity({ host: "example.com", port: 443, timeout: 3000 });
const net = await goSeek.getAdvancedNetworkInfo({ mode: "basic" });
goSeek.dispose();
```

## 7. Lifecycle methods

| Function | Parameters | Return | Description |
|---|---|---|---|
| `clearElevatedCache()` | None | `undefined` | Clears any in-memory snapshots cached by `getElevatedSnapshot()`. |
| `stopMonitoring()` | None | `undefined` | Stops all monitors created by this Go-Seek instance. |
| `dispose()` | None | `undefined` | Stops monitors, clears the elevated cache, and marks this instance disposed. Later API calls on this instance throw an error. |

---

# Browser adapter

The browser entry point (`go-seek/browser`, exporting `createGoSeek`, `createBrowserGoSeek`, and `BrowserGoSeek`) is intentionally limited. Standard web pages cannot read unrestricted host OS or hardware inventory.

```js
import { createGoSeek } from "go-seek/browser";

const goSeek = createGoSeek();
const snapshot = await goSeek.getSnapshot();
console.log(snapshot);
```

## Browser methods

| Function | Parameters | Description |
|---|---|---|
| `getCapabilities()` | None | Lists browser-supported sections, unsupported sections and API availability hints. |
| `getSnapshot()` | None | Returns browser-exposed platform, CPU-core-count and approximate memory hints. |
| `getSystemInfo()` | None | Returns the browser platform and user-agent values. |
| `getCpuInfo()` | None | Returns the browser-reported logical core count. |
| `getMetrics()` | None | Returns a note that detailed host metrics are not available through standard browser APIs. |
| `dispose()` | None | No-op lifecycle method for API consistency. |

### Browser response fields

| Location | Field | Type | Description |
|---|---|---|---|
| Capabilities | `runtime` | string | Always `browser`. |
| Capabilities | `sections` | string[] | `system` and `cpu`. |
| Capabilities | `unsupported` | string[] | `motherboard`, `bios`, `gpuInventory`, `diskInventory`, `usb`, and `pci`. |
| Capabilities | `hints.userAgentData` | boolean | Whether User-Agent Client Hints are present. |
| Capabilities | `hints.deviceMemory` | boolean | Whether approximate device memory is exposed. |
| Capabilities | `hints.hardwareConcurrency` | boolean | Whether logical processor count is exposed. |
| Snapshot system data | `platform` | string / null | Platform hint from User-Agent Client Hints or `navigator.platform`. |
| Snapshot system data | `userAgent` | string / null | Browser user-agent string. |
| Snapshot CPU data | `logicalCores` | number / null | Browser-reported logical processor count. |
| Snapshot memory data | `approximateDeviceMemoryGB` | number / null | Approximate device memory in GB, when exposed by the browser. |
| Snapshot metadata | `runtime` | string | Always `browser`. |
| Snapshot metadata | `collectedAt` | string | ISO-8601 collection timestamp. |

Browser hints are privacy-restricted and may be rounded, unavailable or implementation-dependent. They must not be treated as exact hardware specifications.

---

# Current API coverage and not-yet-exposed data

The underlying `systeminformation` dependency supports more functions than Go-Seek currently exposes. These are **not** part of the Go-Seek `0.1.3` public API yet:

| Not-yet-exposed data | Relevant underlying function |
|---|---|
| Individual RAM/DIMM module layout | `memLayout()` |
| Additional system product/manufacturer/UUID details | `system()` |
| Chassis information | `chassis()` |
| Battery details | `battery()` |
| Fan speeds | `fans()` |
| NPU / AI accelerator details | `npu()` |
| Block-device and partition inventory | `blockDevices()` |
| USB/PCI hot-plug event stream | Not implemented by the current Go-Seek API |

Do not assume that a field or feature listed in the underlying dependency is callable through Go-Seek unless it appears in the public method tables above.

# Platform and availability notes

- The Node adapter is intended for Windows, Linux and macOS. The dependency supports additional platforms for some functions, but Go-Seek's CI and current package support claims are narrower.
- Hardware inventory and sensor access varies by operating system, machine vendor, drivers, optional tools and process permissions.
- GPU load, GPU memory, fan speed and temperatures may require vendor tools or sensor support.
- On Apple Silicon, some temperature/frequency readings may require the optional `macos-smc` package.
- USB and PCI inventory are platform-dependent; an empty array can mean no detected devices or that the current platform does not provide results.
- Treat network addresses, MAC addresses, serial numbers, UUIDs and device identifiers as sensitive information.
- Elevated collection via `getElevatedSnapshot()` is strictly opt-in, runs once per uncached call using the OS's native prompt, and may still return unavailable sections in VMs, containers, or headless environments without interactive approval.

# Electron security

Use Go-Seek in the Electron main process or a UtilityProcess. Keep `contextIsolation: true` and `nodeIntegration: false` in the renderer. Expose only narrowly scoped, validated methods through a preload bridge.

# Privacy and security

Go-Seek collects locally and does not intentionally transmit collected information. Do not log or upload snapshots without user consent. Review sensitive identifiers before sharing diagnostic data. Never expose unrestricted host collection directly to untrusted renderer code. When using `getElevatedSnapshot()`, Go-Seek never stores passwords, modifies `sudoers`/system policies, or runs elevated code automatically during install or import.

# Disclaimer and responsible use

> [!WARNING]
> Go-Seek is provided **"as is"**, without warranty of any kind, express or implied. Please use this package responsibly and only on systems where you have explicit authorization from the owner or administrator.

- **Use responsibly:** Obtain clear user consent before collecting hardware, firmware, network, or identifying information—especially before invoking `getElevatedSnapshot()`.
- **No liability:** Neither Go-Seek nor its author/maintainers are responsible or liable for any misuse, data exposure, security issues, system instability, permission changes, or any direct or indirect damages or activities arising from the use of this package.
- **Compliance:** You are solely responsible for ensuring that your integration complies with applicable laws, privacy regulations, and organizational security policies.

# Development

```bash
npm install
npm test
npm run build
npm pack --dry-run
```

# Underlying data documentation

Go-Seek `0.1.3` uses `systeminformation` v6 APIs. See the upstream documentation for OS-specific notes and detailed collector behavior:

- [Systeminformation v6 documentation](https://systeminformation.io/v6/)
- [OS information](https://systeminformation.io/v6/os.html)
- [System, BIOS and baseboard](https://systeminformation.io/v6/system.html)
- [CPU and CPU metrics](https://systeminformation.io/v6/cpu.html)
- [Memory](https://systeminformation.io/v6/memory.html)
- [Graphics](https://systeminformation.io/v6/graphics.html)
- [Disks and filesystems](https://systeminformation.io/v6/filesystem.html)
- [Network](https://systeminformation.io/v6/network.html)
- [USB](https://systeminformation.io/v6/usb.html)
- [PCI](https://systeminformation.io/v6/pci.html)

# License

MIT
