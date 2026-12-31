# Changelog

## 1.2.0

> **Minor Release (`black-cat`):** Zero-dependency diagnostics suite expansion — CLI, TLS certificate inspector, battery/power, environment/container/VM detection, process listing, privacy redaction, monitor threshold alerts, live throughput/IOPS rates, TCP latency/jitter, proxy & VPN detection, and multi-mount filesystems.

### New Features
- **Zero-dependency CLI (`bin/go-seek.js` / `src/cli.js`):** Added `npx go-seek` with `snapshot`, `metrics [--watch]`, `network`, `battery`, `env`, `processes`, `tls <host>`, `check <target>`, `--redact`, `--json`, `--version`, and `--help`.
- **TLS/SSL Certificate Inspector (`getTlsCertificate`):** Inspects peer certificates via `node:tls` (subject, issuer, SANs, validity dates, `daysRemaining`, `expired`, protocol, cipher, fingerprint).
- **Battery & Power Status (`getBatteryInfo`):** Cross-platform battery/AC info via Linux `/sys/class/power_supply/*`, macOS `pmset -g batt`, and Windows `Win32_Battery`.
- **Privacy Redaction (`redactSnapshot`, `getSnapshot({ redact })`):** Pure-JS (Node, Electron, and Browser) deep redaction supporting masking, deterministic FNV-1a hashing (`hash: true`), custom `fields`, and circular-reference safety.
- **Environment, Container, WSL & VM Detection (`getEnvironmentInfo`):** Detects Docker, Kubernetes, Podman, LXC, containerd, WSL 1/2, hypervisors, CI providers, privilege level, shell, timezone, and locale.
- **Processes & Top Consumers (`getProcesses`, `getTopProcesses`):** Lists running processes on Linux/macOS/Windows and sorts top CPU or memory consumers with strict input validation.
- **Monitor Threshold Alerts:** Added `thresholds` (`cpu`, `memory`, `temperature`) and `alertCooldownMs` to `createGoSeekMonitor` / `startMonitoring()`, emitting `"alert"` events with cooldown protection.
- **Live Throughput & IOPS Rates:** Enriched `getNetworkStats()` with `rx_sec`/`tx_sec` and Linux `getDiskIO()` with `rIO_sec`/`wIO_sec` per-second rate deltas.
- **Network Diagnostics Extras:** Added `measureTcpLatency` (min/avg/max/jitter/loss), `getProxyConfig` (env + macOS `scutil` + Windows registry), `getVpnInterfaces` (added `"proxy"` and `"vpn"` to `BASIC_ADVANCED_NETWORK_SECTIONS`).
- **Multi-Mount Filesystems:** Upgraded Linux (`/proc/mounts`) and macOS (`df -kP`) `getDiskInfo()` to enumerate all local `/dev/` mounts instead of only `/`.

### Types, Packaging & Tests
- Added complete TypeScript declarations in `types/index.d.ts` and `types/browser.d.ts` and exposed `"bin": { "go-seek": "./bin/go-seek.js" }` in `package.json`.
- Added `tests/features.test.js` covering all new parsers, helpers, validation, alerts, redaction, TLS, latency, proxy/VPN, mounts, and CLI commands.
- Updated `README.md`, `docs/USER_MANUAL.md`, and `docs/API.md` for `v1.2.0`.

## 1.1.0

> **Minor Release (`black-cat`):** Minimal devDependencies (`tsup` and `vitest` removed; 135 → 3 lockfile packages), direct pure-ESM `src/` exports, and full migration to Node.js built-in `node --test`.

### Tooling & Packaging
- Removed `tsup` and `vitest` from `devDependencies` (retaining only `typescript` and `@types/node` for strict JSDoc type-checking), shrinking `package-lock.json` from 135 transitive packages to 3.
- Deleted `tsup.config.js` and `vitest.config.js` and removed them from `.npmignore`.
- Published pure ESM `src/` directly by pointing `main`, `module`, and conditional `exports` to `./src/index.js` and `./src/adapters/browser.js` and replacing `"dist"` with `"src"` in `files`.
- Updated `scripts`: `"test": "node --test"`, `"test:watch": "node --test --watch"`, and `"build": "tsc -p jsconfig.json"`.

### Testing & Internal Hooks
- Added non-public internal test-injection helpers (`setCollectorDepsForTesting`, `setGoSeekDepsForTesting`, `setMonitorDepsForTesting`, `setNativeHelpersDepsForTesting`, `setElevatedDepsForTesting`) — not re-exported from `src/index.js` — so all tests run with zero experimental Node flags across Node 20/22/24/26.
- Migrated all 6 existing test files (68 tests) from `vitest` to Node.js built-in `node:test` and `node:assert/strict`.
- Added `tests/cross-os.test.js` verifying every function separately across `linux`, `darwin`, `win32`, `freebsd`, `electron`, and `browser` environments (7 test files, 133 tests total).

### Documentation
- Updated `README.md`, `docs/USER_MANUAL.md`, and `AGENTS.md` for `v1.1.0`, `src/` exports, and the Node.js built-in test runner.

## 1.0.2

> **Patch Release (`black-cat`):** Bug fixes for macOS elevated snapshot scripts, monitor lifecycle safety, network parsers, Windows Wi-Fi/link-speed detection, input validation, public network metadata accuracy, Linux thermal parsing, and CPU load clamping.

### Bug Fixes

#### Elevated Snapshot (`macOS`)
- Sanitized newlines in `asQuote()` so multi-line `reason` strings do not cause `osascript` syntax errors.
- Updated `buildPosixScript()` on macOS to emit `key=value` `sw_vers` fields (`productName`, `productVersion`, `buildVersion`, `model`) so `parsePosixOutput()` captures system metadata accurately.
- Removed `|| echo "thermal unavailable"` fallback from macOS `thermal` collection so failed `powermetrics` calls report `{ available: false }` honestly instead of `{ available: true, data: "thermal unavailable" }`.

#### Monitoring & Client Lifecycle
- Guarded `emitter.emit("error", error)` in `GoSeekMonitor` with `if (running)` so late rejections after `stop()`/`dispose()` do not throw uncaught `EventEmitter` errors.
- Re-tracked restarted monitors in `createGoSeek().startMonitoring()` using `monitor.on("started", ...)` and `monitor.on("stopped", ...)` so `stopMonitoring()` and `dispose()` continue to stop monitors restarted after `stop()`.

#### Network Parsers, Public Info & Validation
- Replaced `parseNmcliWifi()`'s lookbehind split and two-pass unescape with a single-pass scanner (`splitNmcliFields()`) to handle SSIDs ending in escaped backslashes (`\\`).
- Updated `parseMacOsIfconfigLinkSpeeds()` regexes to support fractional speeds (e.g., `2.5Gbase-T` -> `2500` Mbps).
- Updated `parseEndpoint()` and `parseNetstatConnections()` to return `port: null` instead of `0` when the port token is empty.
- Updated `parseWindowsNetshWifi()` to split multi-adapter `netsh wlan show interfaces` output into blocks and prefer the first connected interface.
- Fixed Windows `getLinkSpeeds()` Wi-Fi detection to check both `MediaType` and `Name` combined instead of falling back to `Name` only when `MediaType` is null.
- Validated `sections` in `getAdvancedNetworkInfo()` and `types` in `getDnsRecords()` are arrays, throwing `GoSeekError` (`INVALID_INPUT`) otherwise.
- Fixed `getPublicNetworkInfo()` to set `isp.available` based on actual ISP fields and to preserve numeric `0` ASN values instead of coercing them to `"0"`.

#### Native Collectors
- Trimmed raw sysfs strings before numeric conversion in Linux `getCpuTemperature()` so whitespace-only files do not report `0°C`.
- Clamped `getCpuLoadFromOs()` aggregate and per-core load percentages to `[0, 100]`.

### Tests
- Added regression tests covering macOS elevated `system`/`thermal` scripts, monitor late rejection after `dispose()`, monitor re-tracking across restart, `parseNmcliWifi()` trailing escaped backslashes, fractional `2.5Gbase-T` speeds, empty endpoint ports, multi-adapter `netsh` Wi-Fi parsing, non-array `types`/`sections` validation, `isp.available`, and numeric ASN `0`.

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
