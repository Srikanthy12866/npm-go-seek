# API reference

## createGoSeek() / GoSeek()

Returns a new function-based host collector client.

## createGoSeekMonitor({ interval = 2000 }) / GoSeekMonitor({ interval = 2000 })

Creates a standalone function-based `EventEmitter` monitor for periodic metrics polling.

## createGoSeekError(message, { code?, cause? }) / GoSeekError(...) / isGoSeekError(value)

Creates and checks `GoSeekError` instances (`instanceof GoSeekError` and `instanceof Error` are both preserved).

## getSnapshot({ sections?, redact? })

Collects requested sections concurrently. Each section is returned as `{ available, data }` or `{ available: false, error }`. Defaults to the 10 core host sections (`software`, `battery`, `environment`, `processes` are opt-in). Pass `redact: true` (or a `RedactOptions` object) to mask or hash sensitive identifiers.

## Individual collectors

`getSystemInfo`, `getCpuInfo`, `getMemoryInfo`, `getMotherboardInfo`, `getBiosInfo`, `getGpuInfo`, `getDiskInfo`, `getNetworkInfo`, `getUsbDevices`, `getPciDevices`, `getInstalledSoftware`, `getBatteryInfo`, `getEnvironmentInfo`, `getProcesses`, and `getTopProcesses({ sortBy?, limit? })` collect host data using Node.js built-ins and native OS interfaces (zero runtime dependencies).

## redactSnapshot(value, options?)

Pure-JS helper (also exported from `go-seek/browser`) that deep-clones objects and masks or hashes (`hash: true`) sensitive fields (IPs, MACs, serials, hostnames, usernames, and custom `fields`).

## getMetrics()

Collects current CPU load, memory, CPU frequency, CPU temperature, disk I/O and network statistics. Each group has an availability envelope.

## startMonitoring({ interval = 2000, thresholds?, alertCooldownMs = 0 })

Starts periodic metrics collection and returns an EventEmitter-like monitor:
- `metrics`: emitted with each metrics result (includes `rx_sec`/`tx_sec` network rates and `rIO_sec`/`wIO_sec` disk rates).
- `alert`: emitted with `{ metric, value, threshold, timestamp }` when configured `cpu`, `memory`, or `temperature` thresholds are breached (respecting `alertCooldownMs`).
- `error`: emitted for unexpected monitor errors.
- `started`: emitted when started.
- `stopped`: emitted when stopped.

Minimum interval: 500 ms. Call `monitor.stop()` to stop.

## getCapabilities()

Returns runtime, platform, architecture and collector names. Capabilities indicate what the library attempts to collect; they do not guarantee hardware or permission availability.

## Network information & diagnostics APIs

Available on `createGoSeek()` instances and as standalone exports:

- **Basic & IPv4/IPv6:** `getBasicNetworkInfo()`, `getIpAddresses({ family?, includeInternal?, interfaceName? })`
- **DNS:** `lookupDns(hostname, { family?, all? })`, `getDnsRecords(hostname, { types? })`, `reverseDnsLookup(ip)`, `getDnsServers()`
- **Connectivity & TLS:** `checkTcpConnectivity({ host, port, timeout? })`, `checkPortAccessibility(host, port, { timeout? })`, `checkHttpConnectivity({ url, method?, timeout?, headers? })`, `checkHttpsConnectivity({ url, method?, timeout?, headers? })`, `measureTcpLatency({ host, port, count?, timeout?, intervalMs? })`, `getTlsCertificate({ host, port?, servername?, timeout?, rejectUnauthorized? })`
- **Public network (opt-in outbound fetch):** `getPublicIp({ family?, ipv4Url?, ipv6Url?, timeout? })`, `getPublicNetworkInfo({ ipv4Url?, ipv6Url?, geoUrl?, includeIpv6?, includeGeo?, timeout? })`
- **Advanced network:** `getAdvancedNetworkInfo({ mode?: "basic" | "advanced", sections? })`, `getDefaultGateway()`, `getRoutingTable()`, `getDnsConfig()`, `getWifiInfo()`, `getLinkSpeeds()`, `getNetworkAdapters()`, `getActiveConnections()`, `getListeningPorts()`, `getFirewallRules()`, `getProxyConfig()`, `getVpnInterfaces()`

## CLI (`npx go-seek`)

Commands: `snapshot`, `metrics [--watch]`, `network [--mode basic|advanced]`, `battery`, `env`, `processes [--sort cpu|memory] [--limit n]`, `tls <host>`, `check <url-or-host:port>`, `--version`, `--help`. Supports `--json` and `--redact`.

## dispose()

Stops monitors and prevents further calls on that instance.
