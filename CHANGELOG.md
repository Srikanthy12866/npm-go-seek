# Changelog

## 1.0.1

> **Patch Release (`black-cat`):** Cross-platform bug fixes for Windows PowerShell collectors, macOS network parsers, Linux/POSIX elevated snapshots, monitor lifecycle events, connectivity resource handling, and browser TypeScript exports.

### Bug Fixes

#### Windows
- Fixed a PowerShell syntax error in `getInstalledSoftware()` caused by a missing statement separator (`;`) between `$paths = @(...)` and `Get-ItemProperty`.
- Fixed `getActiveConnections()`, `getListeningPorts()`, and `getFirewallRules()` returning numeric PowerShell enum values instead of string names (`State`, `Direction`, `Action`, `Profile`), which previously caused `getListeningPorts()` to always return `[]`.
- Fixed `getElevatedSnapshot()` UAC elevation failing when `%TEMP%` contains spaces by wrapping the script path in embedded double quotes for `Start-Process -ArgumentList`.

#### Linux & POSIX
- Fixed `getElevatedSnapshot()` on Linux marking valid `bios`, `motherboard`, `disks`, `usb`, `pci`, and `thermal` sections as unavailable whenever the last `for`-loop sysfs/DMI entry was missing or unreadable.
- Fixed `collectElevatedSnapshot()` on Linux/macOS failing with `EACCES` under a `0077` root umask by pre-creating the output file with the calling user's ownership (`0o600`) before invoking elevation.
- Fixed `parseNmcliWifi()` corrupting SSID, signal strength (`NaN`), and interface name when a Wi-Fi SSID contains escaped colons (`\:`).

#### macOS
- Fixed `getNetworkStats()` reading `Opkts` and `Coll` instead of `Ibytes` and `Obytes` on 10-column `netstat -ibn` rows (interfaces without a link-layer address such as `lo0` or `utun0`).
- Fixed `getLinkSpeeds()` hardcoding `status: "up"` for all interfaces with a `media:` line; it now parses `status: active` / `inactive` from `ifconfig` output.

#### Monitoring, Connectivity & Packaging
- Fixed `GoSeekMonitor.stop()` emitting `"stopped"` while `monitor.running` was still `true`.
- Fixed `checkTcpConnectivity()` potentially crashing Node.js with an unhandled `"error"` event during socket teardown by attaching a no-op error handler before `socket.destroy()`.
- Fixed `checkHttpConnectivity()` leaving `response.body` unconsumed on non-`HEAD` requests by cancelling the response stream before returning.
- Fixed `package.json` `exports["."]` so browser bundlers resolve `types` to `./types/browser.d.ts` while Node.js resolves to `./types/index.d.ts`.

### Tests
- Added regression tests covering Windows UAC path quoting, Linux elevated script conditionals, `GoSeekMonitor.stop()` event state, `parseNmcliWifi()` escaped colons, `parseMacOsIfconfigLinkSpeeds()`, `parseMacOsNetstatStats()`, and `checkHttpConnectivity()` body cancellation.

## 1.0.0 LTS (30 months)

> **Major Release (`black-cat`):** Zero-dependency native OS collectors, function-based factory architecture, and a complete Network, DNS, Connectivity, and Advanced Network diagnostics suite.

### Major Architectural & Breaking Changes

```diff
+ Zero runtime dependencies — replaced third-party `systeminformation` with native Node.js built-ins and OS interfaces (/proc, /sys, PowerShell/WMI, sysctl/system_profiler)
+ Function-based factory architecture — refactored GoSeek, GoSeekMonitor, GoSeekError, and BrowserGoSeek from ES classes to factories (`createGoSeek`, `createGoSeekMonitor`, `createGoSeekError`, `isGoSeekError`, `createBrowserGoSeek`) while preserving `new` and `instanceof` compatibility
+ Conditional package exports — `"go-seek"` resolves to `dist/index.js` in Node.js/Electron and `dist/browser.js` in browser bundlers; `"go-seek/browser"` exposes the browser-safe adapter explicitly
```

### Newly Added Network & Diagnostics APIs (26 Exports)

```diff
+ Basic & IPv4/IPv6: getBasicNetworkInfo(), getIpAddresses(options?)
+ DNS: lookupDns(hostname, options?), getDnsRecords(hostname, options?), reverseDnsLookup(ip), getDnsServers(), DNS_RECORD_TYPES
+ Connectivity: checkTcpConnectivity(options), checkPortAccessibility(host, port, options?), checkHttpConnectivity(options), checkHttpsConnectivity(options)
+ Public Network (opt-in): getPublicIp(options?), getPublicNetworkInfo(options?)
+ Advanced Network: getAdvancedNetworkInfo(options?), getDefaultGateway(), getRoutingTable(), getDnsConfig(), getWifiInfo(), getLinkSpeeds(), getNetworkAdapters(), getActiveConnections(), getListeningPorts(), getFirewallRules(), BASIC_ADVANCED_NETWORK_SECTIONS, ALL_ADVANCED_NETWORK_SECTIONS
```

### Documentation, Types & CI

```diff
+ Added complete User Manual (`docs/USER_MANUAL.md`) and updated `README.md` with full 54-API Browser (FE) and OS Support (Node.js) reference tables
+ Updated bundled TypeScript definitions (`types/index.d.ts`, `types/browser.d.ts`) for all 1.0.0 exports and network result types
+ Expanded Vitest coverage (`tests/native.test.js`, `tests/network.test.js`, `tests/elevated.test.js`, `tests/browser.test.js`, `tests/core.test.js`, `tests/monitor.test.js`)
+ Added GitHub Actions workflow concurrency groups to cancel stale branch runs
```

## 0.1.3

> [!TIP]
> **New:** Opt-in elevated hardware, firmware, and system snapshot collection via native OS permission prompts (`getElevatedSnapshot()`), with zero new npm dependencies.

### Newly Added APIs & Exports

```diff
+ GoSeek.prototype.getElevatedSnapshot(options?)
+ GoSeek.prototype.clearElevatedCache()
+ ELEVATED_SECTIONS  // ["system", "bios", "motherboard", "cpu", "memory", "gpu", "disks", "usb", "pci", "thermal"]
+ capabilities.elevatedSnapshot  // boolean (true on win32, darwin, linux)
+ metadata.elevated              // true on elevated snapshot results
+ GoSeekError codes: "PERMISSION_DENIED" | "UNSUPPORTED_PLATFORM" | "ELEVATED_COLLECTION_FAILED"
+ TypeScript type: ElevatedSnapshotOptions
```

### Newly Added Options (`getElevatedSnapshot(options?)`)

```diff
+ options.sections      string[]                         Default: ELEVATED_SECTIONS
+ options.confirm       () => boolean | Promise<boolean> Optional consent hook before OS prompt
+ options.reason        string                           Custom dialog prompt text (macOS osascript)
+ options.timeout       number                           Default: 120000 ms
+ options.cache         boolean                          Default: true (in-memory per section set)
+ options.forceRefresh  boolean                          Default: false
```

### Accessible Parameters from Newly Added Elevated Sections

```diff
+ system       Windows: caption, version, buildNumber, osArchitecture, hostname, manufacturer, model, lastBootUpTime
+              Linux: /etc/os-release key/values + uname
+              macOS: sw_vers key/values + model
+ bios         Windows: Manufacturer, Name, SMBIOSBIOSVersion, SerialNumber, ReleaseDate
+              Linux: bios_vendor, bios_version, bios_date, bios_release
+              macOS: SPHardwareDataType JSON
+ motherboard  Windows: Manufacturer, Product, Version, SerialNumber
+              Linux: board_vendor, board_name, board_version, board_serial, board_asset_tag, product_name, product_serial, product_uuid
+              macOS: SPHardwareDataType JSON
+ cpu          Windows: Name, Manufacturer, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed, CurrentClockSpeed, ProcessorId
+              Linux: /proc/cpuinfo
+              macOS: brand, physicalCores, logicalCores
+ memory       Windows: Manufacturer, PartNumber, SerialNumber, Capacity, Speed, DeviceLocator
+              Linux: dmidecode -t memory (fallback: /proc/meminfo)
+              macOS: SPMemoryDataType JSON
+ gpu          Windows: Name, AdapterCompatibility, DriverVersion, AdapterRAM, VideoProcessor, Status
+              Linux: lspci -mm (VGA/3D/Display)
+              macOS: SPDisplaysDataType JSON
+ disks        Windows: Model, Manufacturer, SerialNumber, Size, InterfaceType, MediaType
+              Linux: lsblk -J (NAME, SIZE, MODEL, SERIAL, TYPE, MOUNTPOINT, TRAN) or /proc/partitions
+              macOS: SPStorageDataType JSON
+ usb          Windows: FriendlyName, Manufacturer, InstanceId, Status
+              Linux: lsusb
+              macOS: SPUSBDataType JSON
+ pci          Windows: FriendlyName, Class, Manufacturer, InstanceId, Status
+              Linux: lspci -mm
+              macOS: SPPCIDataType JSON
+ thermal      Windows: instanceName, temperatureC
+              Linux: /sys/class/thermal/thermal_zone* type/temp
+              macOS: powermetrics --samplers thermal (best-effort)
```

### Documentation & Safety

```diff
+ Added section "3a. Opt-in elevated snapshot — getElevatedSnapshot(options?)" to README.md
+ Added "Disclaimer and responsible use" section to README.md
+ Added elevatedSnapshot and clearElevatedCache() documentation to README.md
+ Added unit tests in tests/elevated.test.js
```

> [!IMPORTANT]
> Go-Seek never requests elevated permissions during `npm install`, on import, or during standard collector calls. Temporary scripts/output are removed in `finally`, and credentials are never stored.

## 0.1.0
- Initial public API foundation.
- OS, CPU, memory, motherboard, BIOS, GPU, disk, network, USB and PCI collectors.
- Best-effort snapshot collection and polling monitor.
- Browser-safe limited information adapter.

- Added manually maintained TypeScript declarations to avoid automatic DTS parsing of JavaScript sources.
