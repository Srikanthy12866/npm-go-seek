# go-seek

Zero-dependency, cross-platform operating-system, hardware inventory, live metrics, and network diagnostics utilities for **Node.js**, **Electron**, and **browsers**.

- **Zero runtime dependencies** — powered by Node.js built-ins and native OS interfaces (`/proc`, `/sys`, PowerShell/WMI, `sysctl`).
- **Consistent availability envelopes** — every snapshot section returns `{ available, data }` or `{ available: false, error }` so missing sensors or restricted permissions never crash your app.
- **Full TypeScript definitions** bundled out of the box (`types/index.d.ts`, `types/browser.d.ts`).

> For the complete guide, examples, Electron patterns, and troubleshooting, read the **[User Manual](docs/USER_MANUAL.md)**.

## Installation

```bash
npm install go-seek
```

Requires **Node.js 20+**.

## Quick Start

```js
import { createGoSeek } from "go-seek";

const goSeek = createGoSeek();

// Collect selected host sections concurrently
const snapshot = await goSeek.getSnapshot({
  sections: ["system", "cpu", "memory", "disks", "network"],
});

// Stream live metrics (minimum interval: 500 ms)
const monitor = goSeek.startMonitoring({ interval: 2000 });
monitor.on("metrics", (sample) => {
  console.log(sample);
});

// Clean up when done
monitor.stop();
goSeek.dispose();
```

### Browser Usage

```js
import { createBrowserGoSeek } from "go-seek/browser";

const browserSeek = createBrowserGoSeek();
const info = await browserSeek.getSnapshot();
browserSeek.dispose();
```

## Key Capabilities

| Area | APIs |
| :--- | :--- |
| **Host Inventory** | `getSnapshot`, `getSystemInfo`, `getCpuInfo`, `getMemoryInfo`, `getMotherboardInfo`, `getBiosInfo`, `getGpuInfo`, `getDiskInfo`, `getNetworkInfo`, `getUsbDevices`, `getPciDevices`, `getInstalledSoftware`, `getCapabilities` |
| **Elevated Diagnostics** | `getElevatedSnapshot`, `ELEVATED_SECTIONS`, `clearElevatedCache` |
| **Live Monitoring** | `getMetrics`, `startMonitoring`, `stopMonitoring`, `createGoSeekMonitor` |
| **Network & DNS** | `getBasicNetworkInfo`, `getIpAddresses`, `lookupDns`, `getDnsRecords`, `reverseDnsLookup`, `getDnsServers`, `checkTcpConnectivity`, `checkPortAccessibility`, `checkHttpConnectivity`, `checkHttpsConnectivity`, `getPublicIp`, `getPublicNetworkInfo`, `getAdvancedNetworkInfo` |
| **Error Handling** | `GoSeekError`, `createGoSeekError`, `isGoSeekError` |

## Documentation

- [User Manual](docs/USER_MANUAL.md)
- [API Reference](docs/API.md)
- [Platform Support](docs/PLATFORMS.md)
- [Security & Privacy](docs/SECURITY.md)

## License

MIT
