# go-seek

> **v1.0.0 (`black-cat`) LTS** — Zero-dependency, cross-platform operating-system, hardware inventory, live metrics, and network diagnostics utilities for **Node.js**, **Electron**, and **browsers**.

- **Zero runtime dependencies** — powered purely by Node.js built-in modules (`node:os`, `node:fs`, `node:dns`, `node:net`, `node:child_process`) and native OS interfaces (`/proc`, `/sys`, PowerShell/WMI, `sysctl`/`system_profiler`).
- **Dual-target package exports** — full native host diagnostics in Node.js / Electron (`go-seek`) and a privacy-safe Web API subset for frontend frameworks (`go-seek/browser`).
- **Consistent availability envelopes** — every snapshot section returns `{ available: true, data }` or `{ available: false, error }` so missing sensors, VMs, or restricted permissions never crash your app.
- **Bundled TypeScript definitions** — ships `types/index.d.ts` and `types/browser.d.ts` out of the box.

> For the full guide, Electron patterns, and troubleshooting, read the **[User Manual](docs/USER_MANUAL.md)** or visit the link (https://srikanthy12866.github.io/srikanthy/products/go-seek-manual) .

---

## Installation

```bash
npm install go-seek
```

- **Node.js:** `>= 20.0.0` (ESM `"type": "module"`)
- **License:** MIT
- **Customization Ideas:** Accepted (Depends on feasibility, Scope, Time)
- **Any Issues:** [Log Here](https://github.com/Srikanthy12866/npm-go-seek/issues)

---

## Quick Start

### Node.js / Electron (Backend)

```js
import { createGoSeek } from "go-seek";

const goSeek = createGoSeek();

// 1. Inspect runtime capabilities
const caps = await goSeek.getCapabilities();

// 2. Collect selected host sections concurrently
const snapshot = await goSeek.getSnapshot({
  sections: ["system", "cpu", "memory", "disks", "network"],
});

if (snapshot.cpu?.available) {
  console.log("CPU:", snapshot.cpu.data);
}

// 3. Stream live metrics (minimum interval: 500 ms)
const monitor = goSeek.startMonitoring({ interval: 2000 });
monitor.on("metrics", (sample) => {
  console.log(sample);
});

// 4. Clean up when finished
monitor.stop();
goSeek.dispose();
```

### Browser (Frontend Frameworks — React, Vue, Angular, etc.)

```js
import { createBrowserGoSeek } from "go-seek/browser";

const browserSeek = createBrowserGoSeek();
const info = await browserSeek.getSnapshot();
console.log(info);
browserSeek.dispose();
```

> **Conditional Exports:** Bundlers targeting browsers automatically resolve `import { createGoSeek } from "go-seek"` to `dist/browser.js` (`go-seek/browser`), exposing only browser-safe Web API hints.

---

## Complete API Reference (v1.0.0)

**Runtime Legend:**
- **Browser (FE):** Whether the method can be called directly from frontend frameworks running in a browser via `go-seek/browser`.
  - `✓ Yes (FE)` — Full browser support
  - `◐ Limited (FE)` — Browser-safe subset (standard Web API hints only)
  - `✕ Backend Only` — Node.js / Electron only (blocked by browser sandbox)
- **OS Support (Node.js):** Backend accessibility where Node.js / Electron reads native OS and firmware interfaces (`Win · Linux · macOS`).

### 1. Client & Lifecycle

| Method / Export | Parameters | Returns | Browser (FE) | OS Support (Node.js) | Description |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `createGoSeek()` | None | `GoSeek \| BrowserGoSeek` | `◐ Limited (FE)` | `Win · Linux · macOS` | Creates a function-based Go-Seek client (maps to browser adapter in browser bundles). |
| `GoSeek()` | None | `GoSeek` | `✕ Backend Only` | `Win · Linux · macOS` | Factory alias for `createGoSeek()` usable with or without `new`. |
| `getCapabilities()` | None | `Promise<Record<string, unknown>>` | `◐ Limited (FE)` | `Win · Linux · macOS` | Returns runtime (`node` / `electron` / `browser`), platform, arch, `elevatedSnapshot` support, and collector names. |
| `dispose()` | None | `void` | `✓ Yes (FE)` | `Win · Linux · macOS` | Stops active monitors, clears elevated cache, and invalidates the instance (no-op in browser). |

### 2. Host Hardware & System Collectors

| Method | Parameters | Returns | Browser (FE) | OS Support (Node.js) | Description |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `getSystemInfo()` | None | `Promise<unknown>` | `◐ Limited (FE)` | `Win · Linux · macOS` | OS platform, distro/release, kernel, hostname, arch, uptime (browser: `{ platform, userAgent }`). |
| `getCpuInfo()` | None | `Promise<unknown>` | `◐ Limited (FE)` | `Win · Linux · macOS` | CPU manufacturer, model, logical/physical cores, clocks, flags, cache (browser: `{ logicalCores }`). |
| `getMemoryInfo()` | None | `Promise<unknown>` | `✕ Backend Only` | `Win · Linux · macOS` | Total, free, used, and available RAM and swap statistics. |
| `getMotherboardInfo()` | None | `Promise<unknown>` | `✕ Backend Only` | `Win · Linux · macOS` | Baseboard manufacturer, model, version, and asset details exposed by OS/firmware. |
| `getBiosInfo()` | None | `Promise<unknown>` | `✕ Backend Only` | `Win · Linux · macOS` | BIOS/UEFI vendor, version, release date, and firmware metadata. |
| `getGpuInfo()` | None | `Promise<unknown>` | `✕ Backend Only` | `Win · Linux · macOS` | `{ controllers, displays }` — detected graphics adapters and attached monitors. |
| `getDiskInfo()` | None | `Promise<unknown>` | `✕ Backend Only` | `Win · Linux · macOS` | `{ layout, filesystems }` — physical storage devices and mounted filesystems. |
| `getNetworkInfo()` | None | `Promise<unknown>` | `✕ Backend Only` | `Win · Linux · macOS` | Host network interfaces, link states, speeds, and interface metadata. |
| `getUsbDevices()` | None | `Promise<unknown>` | `✕ Backend Only` | `Win · Linux · macOS` | Connected USB controllers and peripherals. |
| `getPciDevices()` | None | `Promise<unknown>` | `✕ Backend Only` | `Win · Linux · macOS` | PCI / PCIe bus hardware device inventory. |
| `getInstalledSoftware()` | None | `Promise<unknown>` | `✕ Backend Only` | `Win · Linux · macOS` | Best-effort list of installed OS applications and packages. |

### 3. Snapshots & Opt-In Elevated Diagnostics

| Method / Export | Parameters | Returns | Browser (FE) | OS Support (Node.js) | Description |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `getSnapshot(options?)` | `{ sections?: string[] }` | `Promise<GoSeekSnapshot>` | `◐ Limited (FE)` | `Win · Linux · macOS` | Runs requested collectors concurrently and wraps each section in `{ available, data \| error }`. |
| `getElevatedSnapshot(options?)` | `{ sections?, confirm?, reason?, timeout?, cache?, forceRefresh? }` | `Promise<GoSeekSnapshot>` | `✕ Backend Only` | `Win · Linux · macOS` | Opt-in one-time elevated hardware/firmware snapshot via native OS prompt (UAC / `pkexec` / `osascript`) with per-section in-memory caching. |
| `clearElevatedCache()` | None | `void` | `✕ Backend Only` | `Win · Linux · macOS` | Clears cached elevated snapshot results held in memory. |
| `ELEVATED_SECTIONS` | Readonly constant | `readonly string[]` | `✕ Backend Only` | `Win · Linux · macOS` | Default elevated sections: `system`, `bios`, `motherboard`, `cpu`, `memory`, `gpu`, `disks`, `usb`, `pci`, `thermal`. |

### 4. Live Metrics & Continuous Monitoring

| Method / Export | Parameters | Returns | Browser (FE) | OS Support (Node.js) | Description |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `getMetrics()` | None | `Promise<Record<string, unknown>>` | `◐ Limited (FE)` | `Win · Linux · macOS` | One-shot CPU load, memory, CPU frequency, temperature, disk I/O, and network stats. |
| `startMonitoring(options?)` | `{ interval?: number = 2000 }` (min `500 ms`) | `GoSeekMonitor` | `✕ Backend Only` | `Win · Linux · macOS` | Starts periodic metrics polling; emits `started`, `metrics`, `error`, and `stopped`. |
| `stopMonitoring()` | None | `void` | `✕ Backend Only` | `Win · Linux · macOS` | Stops all active monitors started on the current client. |
| `createGoSeekMonitor(options?)` | `{ interval?: number = 2000 }` | `GoSeekMonitor` | `✕ Backend Only` | `Win · Linux · macOS` | Creates a standalone `EventEmitter` monitor (`start()`, `stop()`, `dispose()`, `running`). |
| `GoSeekMonitor(options?)` | `{ interval?: number = 2000 }` | `GoSeekMonitor` | `✕ Backend Only` | `Win · Linux · macOS` | Factory alias for `createGoSeekMonitor()` usable with or without `new`. |

### 5. Network & DNS Diagnostics

All network APIs are available both on `createGoSeek()` instances and as **standalone named exports**.

| Method / Export | Parameters | Returns | Browser (FE) | OS Support (Node.js) | Description |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `getBasicNetworkInfo()` | None | `BasicNetworkInfo` | `✕ Backend Only` | `Win · Linux · macOS` | Synchronous hostname, OS metadata, arch, runtime, and local interfaces with IPv4/IPv6 addresses. |
| `getIpAddresses(options?)` | `{ family?: 'IPv4' \| 'IPv6' \| 'all', includeInternal?, interfaceName? }` | `IpAddressResult` | `✕ Backend Only` | `Win · Linux · macOS` | Synchronously extracts `{ ipv4, ipv6, all }` local IP address entries. |
| `lookupDns(hostname, options?)` | `hostname: string, { family?: 0 \| 4 \| 6, all?: boolean }` | `Promise<DnsLookupResult>` | `✕ Backend Only` | `Win · Linux · macOS` | Resolves a hostname to IPv4/IPv6 addresses via the OS resolver. |
| `getDnsRecords(hostname, options?)` | `hostname: string, { types?: readonly string[] }` | `Promise<DnsRecordsResult>` | `✕ Backend Only` | `Win · Linux · macOS` | Queries DNS resource records (`A`, `AAAA`, `MX`, `TXT`, `CNAME`, `NS`, `SOA`, `SRV`, `CAA`, etc.). |
| `reverseDnsLookup(ip)` | `ip: string` | `Promise<ReverseDnsResult>` | `✕ Backend Only` | `Win · Linux · macOS` | Reverse PTR DNS lookup for an IPv4/IPv6 address. |
| `getDnsServers()` | None | `string[]` | `✕ Backend Only` | `Win · Linux · macOS` | Synchronously returns configured DNS resolver IP addresses. |
| `DNS_RECORD_TYPES` | Readonly constant | `readonly string[]` | `✕ Backend Only` | `Win · Linux · macOS` | Supported DNS record types accepted by `getDnsRecords()`. |

### 6. Connectivity & Opt-In Public Network

| Method | Parameters | Returns | Browser (FE) | OS Support (Node.js) | Description |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `checkTcpConnectivity(options)` | `{ host: string, port: number, timeout?: number }` | `Promise<TcpConnectivityResult>` | `✕ Backend Only` | `Win · Linux · macOS` | Tests raw TCP socket reachability and measures `latencyMs`. |
| `checkPortAccessibility(host, port, options?)` | `host: string, port: number, { timeout?: number }` | `Promise<PortAccessibilityResult>` | `✕ Backend Only` | `Win · Linux · macOS` | Checks whether a TCP port is open/reachable on a target host. |
| `checkHttpConnectivity(options)` | `{ url: string, method?, timeout?, headers? }` | `Promise<HttpConnectivityResult>` | `✕ Backend Only` | `Win · Linux · macOS` | Performs an HTTP probe returning `connected`, `ok`, `statusCode`, and `latencyMs`. |
| `checkHttpsConnectivity(options)` | `{ url: string, method?, timeout?, headers? }` | `Promise<HttpConnectivityResult>` | `✕ Backend Only` | `Win · Linux · macOS` | Performs an HTTPS probe with TLS verification. |
| `getPublicIp(options?)` | `{ family?: 'IPv4' \| 'IPv6' \| 'both', ipv4Url?, ipv6Url?, timeout? }` | `Promise<PublicIpResult>` | `✕ Backend Only` | `Win · Linux · macOS` | Opt-in outbound lookup of public IPv4/IPv6 address (supports custom endpoints). |
| `getPublicNetworkInfo(options?)` | `{ ipv4Url?, ipv6Url?, geoUrl?, includeIpv6?, includeGeo?, timeout? }` | `Promise<PublicNetworkInfoResult>` | `✕ Backend Only` | `Win · Linux · macOS` | Opt-in outbound lookup of `ipv4`, `ipv6`, `geolocation`, `isp`, `asn`, and `country`. |

### 7. Advanced Network Diagnostics

| Method / Export | Parameters | Returns | Browser (FE) | OS Support (Node.js) | Description |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `getAdvancedNetworkInfo(options?)` | `{ mode?: 'basic' \| 'advanced', sections?: readonly string[] }` | `Promise<AdvancedNetworkInfoResult>` | `✕ Backend Only` | `Win · Linux · macOS` | Aggregates gateway, routes, DNS config, Wi-Fi, link speeds, adapters, stats — plus connections, listening ports, and firewall in `advanced` mode. |
| `getDefaultGateway()` | None | `Promise<Record<string, unknown>>` | `✕ Backend Only` | `Win · Linux · macOS` | Reads default network gateway IP and interface. |
| `getRoutingTable()` | None | `Promise<Array<Record<string, unknown>>>` | `✕ Backend Only` | `Win · Linux · macOS` | Reads OS IP routing table entries. |
| `getDnsConfig()` | None | `Promise<{ servers: string[]; searchDomains: string[] }>` | `✕ Backend Only` | `Win · Linux · macOS` | Reads OS DNS servers and search domains. |
| `getWifiInfo()` | None | `Promise<Record<string, unknown>>` | `✕ Backend Only` | `Win · Linux · macOS` | Collects active Wi-Fi SSID, signal, channel, and link details. |
| `getLinkSpeeds()` | None | `Promise<Array<Record<string, unknown>>>` | `✕ Backend Only` | `Win · Linux · macOS` | Reports link speeds and operational status per interface. |
| `getNetworkAdapters()` | None | `Promise<Array<Record<string, unknown>>>` | `✕ Backend Only` | `Win · Linux · macOS` | Enumerates physical and virtual host network adapters. |
| `getActiveConnections()` | None | `Promise<Array<Record<string, unknown>>>` | `✕ Backend Only` | `Win · Linux · macOS` | Lists active TCP/UDP sockets and connection states. |
| `getListeningPorts()` | None | `Promise<Array<Record<string, unknown>>>` | `✕ Backend Only` | `Win · Linux · macOS` | Lists locally bound listening ports and protocols. |
| `getFirewallRules()` | None | `Promise<Record<string, unknown>>` | `✕ Backend Only` | `Win · Linux · macOS` | Inspects OS firewall status and rules (best-effort; may require elevation). |
| `BASIC_ADVANCED_NETWORK_SECTIONS` | Readonly constant | `readonly string[]` | `✕ Backend Only` | `Win · Linux · macOS` | Default section list for `getAdvancedNetworkInfo({ mode: "basic" })`. |
| `ALL_ADVANCED_NETWORK_SECTIONS` | Readonly constant | `readonly string[]` | `✕ Backend Only` | `Win · Linux · macOS` | Full section list for `getAdvancedNetworkInfo({ mode: "advanced" })`. |

### 8. Browser Adapter (`go-seek/browser`)

| Method / Export | Parameters | Returns | Browser (FE) | OS Support (Node.js) | Description |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `createBrowserGoSeek()` | None | `BrowserGoSeek` | `✓ Yes (FE)` | `N/A (Browser FE)` | Creates a browser-safe client exposing `getCapabilities`, `getSnapshot`, `getSystemInfo`, `getCpuInfo`, `getMetrics`, and `dispose`. |
| `BrowserGoSeek()` | None | `BrowserGoSeek` | `✓ Yes (FE)` | `N/A (Browser FE)` | Factory alias for `createBrowserGoSeek()` usable with or without `new`. |

### 9. Error Handling

| Method / Export | Parameters | Returns | Browser (FE) | OS Support (Node.js) | Description |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `createGoSeekError(message, options?)` | `message: string, { code?, cause? }` | `GoSeekError` | `✕ Backend Only` | `Win · Linux · macOS` | Creates a structured `GoSeekError` preserving `instanceof GoSeekError` and `instanceof Error`. |
| `GoSeekError` | `message: string, { code?, cause? }` | `GoSeekError` | `✕ Backend Only` | `Win · Linux · macOS` | Structured error constructor (`PERMISSION_DENIED`, `UNSUPPORTED_PLATFORM`, `ELEVATED_COLLECTION_FAILED`, etc.). |
| `isGoSeekError(value)` | `value: unknown` | `value is GoSeekError` | `✕ Backend Only` | `Win · Linux · macOS` | Type-guard helper for checking `GoSeekError` instances. |

---

## Usage Examples

### Opt-In Elevated Snapshot

```js
import { createGoSeek, ELEVATED_SECTIONS } from "go-seek";

const goSeek = createGoSeek();

const elevated = await goSeek.getElevatedSnapshot({
  sections: [...ELEVATED_SECTIONS],
  reason: "Collect full SMBIOS and storage hardware diagnostics",
  confirm: async () => true,
  timeout: 120000,
  cache: true,
});

goSeek.clearElevatedCache();
goSeek.dispose();
```

### Network, DNS & Connectivity Diagnostics

```js
import {
  getBasicNetworkInfo,
  getIpAddresses,
  lookupDns,
  getDnsRecords,
  checkTcpConnectivity,
  checkHttpsConnectivity,
  getAdvancedNetworkInfo,
} from "go-seek";

const basic = getBasicNetworkInfo();
const ips = getIpAddresses({ family: "all", includeInternal: false });
const dns = await lookupDns("example.com", { all: true });
const records = await getDnsRecords("example.com", { types: ["A", "AAAA", "MX", "TXT"] });
const tcp = await checkTcpConnectivity({ host: "1.1.1.1", port: 443, timeout: 3000 });
const https = await checkHttpsConnectivity({ url: "https://example.com", timeout: 4000 });
const netReport = await getAdvancedNetworkInfo({ mode: "basic" });
```

### Error Handling

```js
import { createGoSeekError, isGoSeekError } from "go-seek";

try {
  throw createGoSeekError("Elevation declined", { code: "PERMISSION_DENIED" });
} catch (err) {
  if (isGoSeekError(err)) {
    console.error(`[${err.code}] ${err.message}`);
  }
}
```

---

## Documentation

- [User Manual](docs/USER_MANUAL.md)
- [Web Manual](https://srikanthy12866.github.io/srikanthy/products/go-seek-manual)
- [API Reference](docs/API.md)
- [Platform Support](docs/PLATFORMS.md)
- [Security & Privacy](docs/SECURITY.md)
- [Changelog](CHANGELOG.md)


## License

MIT

## Contributions

Accepted through forking and PR Merges - (Srikanth)by dev

## Complains: 

I know the site is not liking to you for user manual. Due to time constrain, this is the best i could achieve at the movement. Thank you for understanding. - Srikanth Yepalagunta

## Media about Dev
- [linkedin](https://www.linkedin.com/in/sri12866/)

