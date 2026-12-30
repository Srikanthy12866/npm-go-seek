# go-seek

> **v1.1.0 (`black-cat`)** — Zero-dependency, cross-platform operating-system, hardware inventory, live metrics, and network diagnostics utilities for **Node.js**, **Electron**, and **browsers**.

- **Zero runtime dependencies** — built on Node.js built-ins (`node:os`, `node:fs`, `node:dns`, `node:net`, `node:child_process`) and native OS interfaces (`/proc`, `/sys`, PowerShell/WMI, `sysctl`/`system_profiler`).
- **Dual-target package exports** — full native host diagnostics in Node.js / Electron (`go-seek`) and a privacy-safe Web API subset for browsers (`go-seek/browser`).
- **Consistent availability envelopes** — every snapshot section returns `{ available: true, data }` or `{ available: false, error }` so missing sensors, VMs, or restricted permissions never crash your app.
- **Bundled TypeScript definitions** — ships `types/index.d.ts` and `types/browser.d.ts` out of the box.

> For full API details, Electron patterns, and troubleshooting, see the **[User Manual](docs/USER_MANUAL.md)** or the **[Web Manual](https://srikanthy12866.github.io/srikanthy/products/go-seek-manual)**.

---

## Installation

```bash
npm install go-seek
```

- **Node.js:** `>= 20.0.0` (ESM `"type": "module"`)
- **License:** MIT
- **Issues:** [Report on GitHub](https://github.com/Srikanthy12866/npm-go-seek/issues)

---

## Core Functionality

| Area | Key Exports / Methods | Runtime | Summary |
| :--- | :--- | :--- | :--- |
| **System & Hardware Collectors** | `getSystemInfo`, `getCpuInfo`, `getMemoryInfo`, `getMotherboardInfo`, `getBiosInfo`, `getGpuInfo`, `getDiskInfo`, `getNetworkInfo`, `getUsbDevices`, `getPciDevices`, `getInstalledSoftware` | Node.js / Electron (Win, Linux, macOS) | Reads host OS, CPU, RAM, firmware, GPU, storage, interface, USB, PCI, and installed package details. |
| **Snapshots & Elevated Diagnostics** | `getSnapshot`, `getElevatedSnapshot`, `clearElevatedCache`, `ELEVATED_SECTIONS` | Node.js / Electron (Win, Linux, macOS) | Concurrent section collection with opt-in one-time OS elevation prompt (UAC / `pkexec` / `osascript`) and in-memory caching. |
| **Live Metrics & Monitoring** | `getMetrics`, `startMonitoring`, `stopMonitoring`, `createGoSeekMonitor` | Node.js / Electron (Win, Linux, macOS) | One-shot metrics and periodic `EventEmitter` polling (min interval `500 ms`) emitting `started`, `metrics`, `error`, and `stopped`. |
| **Network, DNS & Connectivity** | `getBasicNetworkInfo`, `getIpAddresses`, `lookupDns`, `getDnsRecords`, `reverseDnsLookup`, `checkTcpConnectivity`, `checkHttpConnectivity`, `getPublicIp`, `getPublicNetworkInfo`, `getAdvancedNetworkInfo` | Node.js / Electron (Win, Linux, macOS) | Local IPv4/IPv6 info, DNS & reverse DNS, TCP/HTTP/HTTPS probes, opt-in public IP/geo lookups, and advanced routing/Wi-Fi/socket/firewall diagnostics (client & standalone exports). |
| **Browser Adapter** | `createBrowserGoSeek`, `BrowserGoSeek` (`go-seek/browser`) | Browser (FE) | Privacy-safe Web API hints (`system`, `cpu`, `memory`) without privileged host access. |
| **Structured Errors** | `createGoSeekError`, `GoSeekError`, `isGoSeekError` | Node.js / Electron | Typed errors preserving `instanceof` with codes such as `INVALID_INPUT`, `PERMISSION_DENIED`, `UNSUPPORTED_PLATFORM`, and `ELEVATED_COLLECTION_FAILED`. |

---

## Quick Start

### Node.js / Electron

```js
import { createGoSeek } from "go-seek";

const goSeek = createGoSeek();

const snapshot = await goSeek.getSnapshot({
  sections: ["system", "cpu", "memory", "disks", "network"],
});

if (snapshot.cpu?.available) {
  console.log("CPU:", snapshot.cpu.data);
}

const monitor = goSeek.startMonitoring({ interval: 2000 });
monitor.on("metrics", (sample) => console.log(sample));

// Clean up when finished
monitor.stop();
goSeek.dispose();
```

### Browser (`go-seek/browser`)

```js
import { createBrowserGoSeek } from "go-seek/browser";

const browserSeek = createBrowserGoSeek();
const info = await browserSeek.getSnapshot();
console.log(info);
browserSeek.dispose();
```

> Browser bundlers automatically resolve `import { createGoSeek } from "go-seek"` to `src/adapters/browser.js` via conditional exports.

---

## Documentation & References

- [User Manual](docs/USER_MANUAL.md) — complete guide, examples, and Electron integration
- [Web Manual](https://srikanthy12866.github.io/srikanthy/products/go-seek-manual) — hosted documentation
- [API Reference](docs/API.md) — detailed method and export reference
- [Platform Support](docs/PLATFORMS.md) — OS capabilities and validation notes
- [Security & Privacy](docs/SECURITY.md) — privacy and Electron security guidance
- [Changelog](CHANGELOG.md) — release history

---

## License & Contributions

- **License:** MIT
- **Contributions:** Accepted via fork and pull request (customization ideas welcome depending on scope and feasibility).
- **Issues:** [GitHub Issues](https://github.com/Srikanthy12866/npm-go-seek/issues)
- **Author:** Srikanth Yepalagunta — [LinkedIn](https://www.linkedin.com/in/sri12866/)
