# Go-Seek

Go-Seek is a JavaScript library for collecting operating-system and hardware information from Node.js and Electron applications, with a limited browser adapter.

> Early development release: `0.1.0`. Hardware fields vary by OS, permissions, drivers and device. Treat unavailable values as normal.

## Requirements

- Node.js 20 or newer for the host adapter.
- Windows, Linux or macOS. Actual collector coverage differs by platform.

## Install

```bash
npm install go-seek
```

## Node.js / Electron main process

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

The snapshot uses a best-effort envelope for each section:

```js
{
  cpu: { available: true, data: { /* collector-specific data */ } },
  bios: { available: false, error: "Permission denied" },
  metadata: {
    collectedAt: "ISO-8601 timestamp",
    runtime: "node",
    platform: "linux",
    architecture: "x64"
  }
}
```

## Available methods

- `getSystemInfo()`
- `getCpuInfo()`
- `getMemoryInfo()`
- `getMotherboardInfo()`
- `getBiosInfo()`
- `getGpuInfo()`
- `getDiskInfo()`
- `getNetworkInfo()`
- `getUsbDevices()`
- `getPciDevices()`
- `getSnapshot({ sections })`
- `getMetrics()`
- `getCapabilities()`
- `startMonitoring({ interval })`
- `stopMonitoring()`
- `dispose()`

`getSnapshot()` accepts an optional `sections` array, for example `["system", "cpu", "memory"]`.

## Monitoring

```js
const monitor = goSeek.startMonitoring({ interval: 2000 });

monitor.on("metrics", (metrics) => {
  console.log(metrics);
});

monitor.on("error", (error) => {
  console.error("Monitoring error:", error);
});

// When finished:
monitor.stop();
```

The minimum supported interval is 500 ms. The monitor prevents overlapping collection cycles. The metrics returned are best-effort; individual metric groups may be unavailable.

## Browser adapter

```js
import { createGoSeek } from "go-seek/browser";

const goSeek = createGoSeek();
console.log(await goSeek.getSnapshot());
```

Standard browsers cannot inspect unrestricted host hardware. The browser adapter only returns browser-exposed hints such as platform, logical processor count and approximate device memory where available. For full host information, use Node.js or an Electron main/utility process.

## Electron security

Use Go-Seek in the Electron main process or a UtilityProcess. Do not enable `nodeIntegration` in the renderer just to access this package. Expose narrowly scoped methods through a context-isolated preload bridge and validate IPC inputs.

## Privacy and security

Go-Seek collects locally and does not intentionally transmit collected information. System details, network addresses, MAC addresses, device identifiers and serial numbers can be sensitive. Do not log or upload snapshots without user consent. Review collected fields before sharing diagnostics. Never expose the library directly to untrusted renderer code.

## Development

```bash
npm install
npm test
npm run build
npm pack --dry-run
```

## Platform notes

The underlying `systeminformation` library uses platform-specific facilities. Some values can be missing, delayed, permission-restricted or unsupported. Temperature sensors and GPU metrics are especially hardware/driver dependent. Do not interpret missing values as zero.

## License

MIT
