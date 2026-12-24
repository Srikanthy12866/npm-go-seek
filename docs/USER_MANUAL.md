# Go-Seek User Manual

**Package:** `go-seek` (v1.0.0 · codename `black-cat`)  
**Runtime:** Node.js ≥ 20, Electron (Main / UtilityProcess), and Browser (`go-seek/browser`)  
**Runtime Dependencies:** `0` (pure Node.js built-ins + native OS interfaces)

---

## Table of Contents

1. [Installation & Requirements](#1-installation--requirements)
2. [Quick Start](#2-quick-start)
3. [Host Hardware & System Collectors](#3-host-hardware--system-collectors)
4. [Snapshots & Availability Envelopes](#4-snapshots--availability-envelopes)
5. [Elevated Hardware Snapshots](#5-elevated-hardware-snapshots)
6. [Live Metrics & Continuous Monitoring](#6-live-metrics--continuous-monitoring)
7. [Network Information & Diagnostics](#7-network-information--diagnostics)
8. [Browser Adapter (`go-seek/browser`)](#8-browser-adapter-go-seekbrowser)
9. [Electron Integration Pattern](#9-electron-integration-pattern)
10. [Error Handling](#10-error-handling)
11. [Security & Privacy Guidelines](#11-security--privacy-guidelines)
12. [Platform Support & Troubleshooting](#12-platform-support--troubleshooting)

---

## 1. Installation & Requirements

```bash
npm install go-seek
```

- **Node.js:** `>= 20.0.0` (ESM `"type": "module"`).
- **Zero runtime dependencies:** Uses Node.js built-in modules (`node:os`, `node:fs`, `node:dns`, `node:net`, `node:child_process`) and native OS interfaces (`/proc`, `/sys`, PowerShell/WMI, `sysctl`/`system_profiler`).
- **TypeScript:** Bundled type definitions in `types/index.d.ts` and `types/browser.d.ts` work out of the box with no extra `@types/*` packages required.

---

## 2. Quick Start

### Node.js / Electron Host

```js
import { createGoSeek } from "go-seek";

const goSeek = createGoSeek();

const snapshot = await goSeek.getSnapshot({
  sections: ["system", "cpu", "memory", "disks", "network"],
});

console.log(snapshot.cpu);
console.log(snapshot.memory);

// Always dispose when finished to stop any active monitors
goSeek.dispose();
```

### Browser (Client-Safe Subset)

```js
import { createBrowserGoSeek } from "go-seek/browser";

const browserSeek = createBrowserGoSeek();
const info = await browserSeek.getSnapshot();
console.log(info);
browserSeek.dispose();
```

---

## 3. Host Hardware & System Collectors

Create a client with `createGoSeek()` (or `new GoSeek()`). Every collector returns a plain JSON-serializable object:

| Method | Description |
| :--- | :--- |
| `getSystemInfo()` | OS platform, distro/release, kernel version, hostname, architecture, and uptime. |
| `getCpuInfo()` | CPU manufacturer, model, logical/physical core counts, base/max clocks, flags, and cache info. |
| `getMemoryInfo()` | Total, free, used, available RAM and swap statistics. |
| `getMotherboardInfo()` | Baseboard manufacturer, model, version, and asset details (when exposed by OS/firmware). |
| `getBiosInfo()` | BIOS/UEFI vendor, version, release date, and boot mode (when readable). |
| `getGpuInfo()` | `{ controllers, displays }` — detected graphics adapters and attached monitors. |
| `getDiskInfo()` | `{ layout, filesystems }` — physical storage devices and mounted filesystem capacities. |
| `getNetworkInfo()` | Detected network interfaces, link states, speeds, and interface metadata. |
| `getUsbDevices()` | Connected USB controllers and peripherals. |
| `getPciDevices()` | PCI / PCIe bus device inventory. |
| `getInstalledSoftware()` | Best-effort list of installed applications/packages reported by the host OS. |
| `getCapabilities()` | Runtime (`node` / `electron`), OS platform, architecture, and available collector names. |

---

## 4. Snapshots & Availability Envelopes

`getSnapshot({ sections? })` runs the requested collectors concurrently and wraps each section in a uniform `SectionResult` envelope so one restricted sensor never crashes the entire snapshot:

```ts
interface SectionResult<T = unknown> {
  available: boolean;
  data?: T;
  error?: string;
}
```

### Example

```js
import { createGoSeek } from "go-seek";

const goSeek = createGoSeek();
const snap = await goSeek.getSnapshot({
  sections: ["system", "cpu", "memory", "gpu"],
});

if (snap.cpu?.available) {
  console.log("CPU:", snap.cpu.data);
} else {
  console.warn("CPU unavailable:", snap.cpu?.error);
}

console.log("Metadata:", snap.metadata);
// { collectedAt, runtime, platform, architecture }
```

Default sections when `sections` is omitted: all supported host sections (`system`, `cpu`, `memory`, `motherboard`, `bios`, `gpu`, `disks`, `network`, `usb`, `pci`, `software`).

---

## 5. Elevated Hardware Snapshots

Some firmware and hardware fields (such as SMBIOS/DMI serials, detailed DIMM SPD tables, or restricted thermal/storage registers) require administrator privileges on Linux, macOS, or Windows.

Use `getElevatedSnapshot(options)` with an explicit `confirm` callback so privilege elevation is always opt-in and transparent:

```js
import { createGoSeek, ELEVATED_SECTIONS } from "go-seek";

const goSeek = createGoSeek();

const elevated = await goSeek.getElevatedSnapshot({
  sections: [...ELEVATED_SECTIONS],
  reason: "Collect full SMBIOS and storage hardware diagnostics",
  confirm: async () => true, // prompt the user in your app UI
  timeout: 15000,
  cache: true,
  forceRefresh: false,
});

// Clear cached elevated data when no longer needed
goSeek.clearElevatedCache();
```

---

## 6. Live Metrics & Continuous Monitoring

### One-Shot Live Metrics

```js
const metrics = await goSeek.getMetrics();
// Returns availability envelopes for CPU load, memory, CPU frequency,
// CPU temperature, disk I/O, and network throughput.
```

### Periodic Monitor (`EventEmitter`)

```js
const monitor = goSeek.startMonitoring({ interval: 2000 }); // minimum: 500 ms

monitor.on("started", () => console.log("Monitoring started"));
monitor.on("metrics", (sample) => {
  console.log("CPU load:", sample.cpuLoad);
  console.log("Memory:", sample.memory);
});
monitor.on("error", (err) => console.error("Monitor error:", err));
monitor.on("stopped", () => console.log("Monitoring stopped"));

// Stop when done
monitor.stop();
goSeek.dispose();
```

You can also instantiate a standalone monitor directly via `createGoSeekMonitor({ interval: 2000 })`.

---

## 7. Network Information & Diagnostics

All network functions are available **both** on `createGoSeek()` instances and as **standalone named exports** from `go-seek`.

### 7.1 Local Interfaces & IP Addresses

```js
import { getBasicNetworkInfo, getIpAddresses } from "go-seek";

const basic = getBasicNetworkInfo();
const ips = getIpAddresses({ family: "all", includeInternal: false });
console.log(ips.ipv4, ips.ipv6);
```

### 7.2 DNS Diagnostics

```js
import {
  lookupDns,
  getDnsRecords,
  reverseDnsLookup,
  getDnsServers,
  DNS_RECORD_TYPES,
} from "go-seek";

const resolved = await lookupDns("example.com", { all: true });
const records = await getDnsRecords("example.com", { types: ["A", "AAAA", "MX", "TXT"] });
const ptr = await reverseDnsLookup("1.1.1.1");
const servers = getDnsServers();
```

### 7.3 TCP, Port, HTTP & HTTPS Connectivity Checks

```js
import {
  checkTcpConnectivity,
  checkPortAccessibility,
  checkHttpConnectivity,
  checkHttpsConnectivity,
} from "go-seek";

const tcp = await checkTcpConnectivity({ host: "1.1.1.1", port: 443, timeout: 3000 });
const port = await checkPortAccessibility("127.0.0.1", 5432, { timeout: 2000 });
const https = await checkHttpsConnectivity({ url: "https://example.com", timeout: 5000 });
```

### 7.4 Opt-In Public IP & Geolocation

> **Privacy note:** `getPublicIp()` and `getPublicNetworkInfo()` perform outbound HTTPS requests only when explicitly called. You can pass custom `ipv4Url`, `ipv6Url`, and `geoUrl` endpoints if you host your own lookup service.

```js
import { getPublicIp, getPublicNetworkInfo } from "go-seek";

const pub = await getPublicIp({ family: "IPv4", timeout: 4000 });
const details = await getPublicNetworkInfo({ includeIpv6: false, includeGeo: true });
```

### 7.5 Advanced Network Diagnostics

```js
import {
  getAdvancedNetworkInfo,
  getDefaultGateway,
  getRoutingTable,
  getDnsConfig,
  getWifiInfo,
  getLinkSpeeds,
  getNetworkAdapters,
  getActiveConnections,
  getListeningPorts,
  getFirewallRules,
} from "go-seek";

// mode: "basic" (gateway, routes, dnsConfig, wifi, linkSpeeds, adapters, stats)
// or "advanced" (adds active connections, listening ports, and firewall rules)
const netReport = await getAdvancedNetworkInfo({ mode: "basic" });
```

---

## 8. Browser Adapter (`go-seek/browser`)

Import from `go-seek/browser` when bundling for web browsers. Browsers restrict direct hardware access for security, so this adapter safely returns only standard web-platform signals (logical concurrency, device memory hint, user agent/platform, online status, screen/viewport metrics) without throwing errors or importing Node.js built-ins.

```js
import { createBrowserGoSeek } from "go-seek/browser";

const client = createBrowserGoSeek();
const capabilities = await client.getCapabilities();
const snapshot = await client.getSnapshot();
const metrics = await client.getMetrics();
client.dispose();
```

---

## 9. Electron Integration Pattern

For Electron applications, always run `go-seek` inside the **main process** or an isolated **Electron `UtilityProcess`**, and expose only narrowly scoped IPC channels through a sandboxed `preload` script:

```js
// preload.cjs (contextIsolation: true, nodeIntegration: false, sandbox: true)
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hostTelemetry", {
  getSnapshot: (sections) => ipcRenderer.invoke("goseek:snapshot", sections),
  getMetrics: () => ipcRenderer.invoke("goseek:metrics"),
});
```

---

## 10. Error Handling

`go-seek` throws structured `GoSeekError` instances for invalid options, disposed instances, or collector failures:

```js
import { createGoSeek, isGoSeekError } from "go-seek";

try {
  const goSeek = createGoSeek();
  goSeek.dispose();
  await goSeek.getCpuInfo(); // throws GoSeekError
} catch (err) {
  if (isGoSeekError(err)) {
    console.error(`[${err.code}] ${err.message}`);
  }
}
```

---

## 11. Security & Privacy Guidelines

- Collect only the `sections` your application needs.
- Redact serial numbers, MAC addresses, IP addresses, and hostnames before sharing or uploading snapshots.
- Do not pass untrusted user input directly to shell commands or elevated snapshot options.
- Treat `available: false` as a normal outcome on restricted OSes, VMs, or containers.

---

## 12. Platform Support & Troubleshooting

| Platform | Hardware Collectors | Elevated Snapshots | Network Diagnostics |
| :--- | :--- | :--- | :--- |
| **Linux** | Full (`/proc`, `/sys`, standard utilities) | Supported (`confirm` required) | Full |
| **Windows** | Full (Node + PowerShell/WMI) | Supported (`confirm` required) | Full |
| **macOS** | Full (Node + `sysctl` / `system_profiler`) | Supported (`confirm` required) | Full |
| **Browser** | Standard Web API hints (`go-seek/browser`) | N/A | Online/connection hints only |

### Common Issues
- **Some fields return `available: false` or `null`:** Virtual machines, containers, and non-root accounts often hide SMBIOS/DMI tables, thermal sensors, or firewall rules. Always check `section.available` before reading `section.data`.
- **Monitor keeps Node.js alive on exit:** Call `monitor.stop()` or `goSeek.dispose()` during application shutdown.
- **Interval too fast:** `startMonitoring` enforces a minimum interval of `500 ms` to prevent CPU saturation.
