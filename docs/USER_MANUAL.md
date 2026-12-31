# Go-Seek User Manual

**Package:** `go-seek` (`v1.2.0` · codename `black-cat`)  
**Works on:** Node.js ≥ 20, Electron, and Web Browsers (`go-seek/browser`)  
**Extra packages needed:** **0** (zero runtime dependencies — everything uses built-in tools!)

---

## What Is Go-Seek?

Imagine taking your computer to a friendly doctor for a quick check-up. The doctor checks:

- **How strong your computer is** (its brain, memory, storage, and graphics).
- **How hard it is working right now** (is it calm, busy, or getting warm?).
- **How well it can talk to the internet** (Wi-Fi, addresses, phonebook lookups, and open doors).

**Go-Seek** is that check-up helper for your code!  
You ask it simple questions like *"How much memory does this computer have?"* or *"Can I reach `example.com`?"*, and it gives you neat, easy-to-read answers.

---

## Words Made Simple

Before we start, here is a mini dictionary of computer words used in this manual:

| Word | What It Means (Simple Version) |
| :--- | :--- |
| **CPU** | The computer's **brain**. It does all the math and thinking. |
| **Memory (RAM)** | The computer's **desk**. A bigger desk lets it work on more homework at once. |
| **Disk** | The computer's **backpack / closet**. It keeps your files and apps safe even when powered off. |
| **GPU** | The computer's **artist**. It draws pictures, videos, and games on your screen. |
| **Motherboard** | The big flat board inside that **connects every part** so they can talk to each other. |
| **BIOS / UEFI** | The tiny helper program that **wakes up your computer** when you press the power button. |
| **IP Address** | Your computer's **street address** on a network (like `192.168.1.10` or `127.0.0.1`). |
| **DNS** | The internet's **phonebook**. It turns easy names (like `example.com`) into IP addresses. |
| **Port** | A numbered **door** on a computer (for example, websites usually use door `80` or `443`). |
| **Firewall** | The **security guard** that decides which messages are allowed in or out. |
| **Admin / Elevated Access** | A **special key** (like asking a parent or teacher) needed to peek at locked parts of a computer. |
| **Browser Sandbox** | A **safety fence** around web browsers so random websites cannot snoop on your computer parts. |
| **Snapshot** | A **group photo** of many computer facts taken at the same moment. |
| **Dispose** | **Cleaning up your toys** when you are done so the app stops running and closes nicely. |

---

## Table of Contents

1. [Installation & What You Need](#1-installation--what-you-need)
2. [Your First Program (Quick Start)](#2-your-first-program-quick-start)
3. [Checking Your Computer Parts (Host Collectors)](#3-checking-your-computer-parts-host-collectors)
4. [Taking a Group Photo (Snapshots & Envelopes)](#4-taking-a-group-photo-snapshots--envelopes)
5. [Asking Permission for Locked Parts (Elevated Snapshots)](#5-asking-permission-for-locked-parts-elevated-snapshots)
6. [Watching Your Computer Live (Metrics & Monitoring)](#6-watching-your-computer-live-metrics--monitoring)
7. [Checking Your Internet & Network](#7-checking-your-internet--network)
8. [Using Go-Seek in a Web Browser (`go-seek/browser`)](#8-using-go-seek-in-a-web-browser-go-seekbrowser)
9. [Using Go-Seek in Electron Apps](#9-using-go-seek-in-electron-apps)
10. [Handling Errors Safely](#10-handling-errors-safely)
11. [Safety & Privacy Rules](#11-safety--privacy-rules)
12. [Platform Support & Troubleshooting](#12-platform-support--troubleshooting)
13. [Command-Line Interface (`go-seek` / `npx go-seek`)](#13-command-line-interface-go-seek--npx-go-seek)

---

## 1. Installation & What You Need

Install `go-seek` in your project folder using one command:

```bash
npm install go-seek
```

What you need:

- **Node.js `20.0.0` or newer** using ES Modules (`"type": "module"` in your `package.json`).
- **No extra dependencies** — Go-Seek only uses Node.js built-ins (`node:os`, `node:fs`, `node:dns`, `node:net`, `node:child_process`) and your operating system's own tools (`/proc`, `/sys`, PowerShell/WMI, `sysctl`, `system_profiler`).
- **TypeScript support built in** — type definitions (`types/index.d.ts` and `types/browser.d.ts`) come inside the package automatically.

---

## 2. Your First Program (Quick Start)

Think of Go-Seek in **3 easy steps**:
1. **Create** a helper (`createGoSeek()`).
2. **Ask** for information (`getSnapshot()`, `getCpuInfo()`, etc.).
3. **Clean up** when finished (`dispose()`).

### Example A: Running on Your Computer (Node.js / Electron)

```js
// Step 1: Import the helper creator
import { createGoSeek } from "go-seek";

// Step 2: Create your Go-Seek helper
const goSeek = createGoSeek();

// Step 3: Ask for a "group photo" (snapshot) of a few computer parts
const snapshot = await goSeek.getSnapshot({
  sections: ["system", "cpu", "memory", "disks", "network"],
});

// Step 4: Check if the answer is ready before using it
if (snapshot.cpu?.available) {
  console.log("My CPU (brain):", snapshot.cpu.data);
} else {
  console.log("Could not read CPU:", snapshot.cpu?.error);
}

if (snapshot.memory?.available) {
  console.log("My Memory (desk):", snapshot.memory.data);
}

// Step 5: Always clean up when you are done!
goSeek.dispose();
```

### Example B: Running Inside a Web Browser

Web browsers have a safety fence, so use the browser-safe version:

```js
import { createBrowserGoSeek } from "go-seek/browser";

const browserSeek = createBrowserGoSeek();

// Ask for the safe browser hints (like browser name and CPU core count)
const info = await browserSeek.getSnapshot();
console.log(info);

browserSeek.dispose();
```

> **Tip:** If you use a browser bundler (like Vite or Webpack), importing `createGoSeek` from `"go-seek"` automatically switches to the safe browser version!

---

## 3. Checking Your Computer Parts (Host Collectors)

First create a client with `const goSeek = createGoSeek();` (or `new GoSeek()`).  
Then you can ask about **one part at a time**. Each method returns a clean JavaScript object:

| Method | What It Checks (Simple Version) |
| :--- | :--- |
| `getSystemInfo()` | Which OS you have (Windows, Linux, macOS), version, computer name, uptime, and architecture. |
| `getCpuInfo()` | Your computer's **brain**: brand, model name, speed (GHz), logical cores, physical cores, and processor count. |
| `getMemoryInfo()` | Your computer's **desk**: total, free, used, and available RAM (plus swap space). |
| `getMotherboardInfo()` | The **main board** inside: maker, model, version, and serial/asset info (when the OS shares it). |
| `getBiosInfo()` | The **wake-up program** (BIOS/UEFI): vendor, version, release date, and serial (when readable). |
| `getGpuInfo()` | Your **artist**: `{ controllers, displays }` — graphics cards and connected monitors. |
| `getDiskInfo()` | Your **backpack**: `{ layout, filesystems }` — hard drives/SSDs and how full each folder/drive is. |
| `getNetworkInfo()` | Your **network plugs & Wi-Fi**: list of interfaces, IP addresses, MAC addresses, and status. |
| `getUsbDevices()` | Anything plugged into a **USB port** (mouse, keyboard, flash drive, webcam). |
| `getPciDevices()` | Parts plugged directly inside the **PCI/PCIe slots** (like graphics or Wi-Fi cards). |
| `getInstalledSoftware()` | A best-effort list of **apps and packages** installed on the computer. |
| `getCapabilities()` | Tells you **what Go-Seek can do here** (runtime, OS, sections, metrics, and whether elevated access is supported). |

---

## 4. Taking a Group Photo (Snapshots & Envelopes)

Instead of calling 10 methods one by one, `getSnapshot({ sections? })` asks for **all of them at the same time** (faster!) and puts each answer inside a **sealed envelope**:

```ts
{
  available: true,  // Good news! The answer is inside "data"
  data: ...
}
```
*or, if the computer refused or did not have that sensor:*
```ts
{
  available: false, // No crash! Here is why it was missing
  error: "Reason it could not be read"
}
```

Why envelopes are awesome: if **one** part is locked or missing (like a temperature sensor inside a virtual machine), your whole program **does NOT crash**!

### Default vs. Optional Sections

- **10 default sections** (included when you call `getSnapshot()` with no options):
  `system`, `cpu`, `memory`, `motherboard`, `bios`, `gpu`, `disks`, `network`, `usb`, `pci`
- **4 optional sections** (only collected if you ask for them by name):
  `software`, `battery`, `environment`, `processes`
- **Privacy redaction:** Pass `redact: true` (or a `RedactOptions` object) to mask or hash serial numbers, MAC addresses, IP addresses, hostnames, and usernames automatically.

### Example

```js
import { createGoSeek } from "go-seek";

const goSeek = createGoSeek();

// Ask for 4 specific parts (and even include optional "software" if you want!)
const snap = await goSeek.getSnapshot({
  sections: ["system", "cpu", "memory", "software"],
});

if (snap.cpu?.available) {
  console.log("CPU:", snap.cpu.data);
} else {
  console.warn("CPU was unavailable:", snap.cpu?.error);
}

// Every snapshot also includes when and where the photo was taken
console.log("Metadata:", snap.metadata);
// Example: { collectedAt: "...", runtime: "node", platform: "linux", architecture: "x64" }

goSeek.dispose();
```

---

## 5. Asking Permission for Locked Parts (Elevated Snapshots)

Some computer details — like factory serial numbers, detailed RAM chip stickers, or temperature chips — are kept in a **locked box** by Windows, macOS, and Linux. Only an administrator (like a parent with the master key) can open it.

`getElevatedSnapshot(options)` **politely asks the user once** using the computer's own official permission pop-up:
- **Windows:** UAC prompt
- **macOS:** Administrator password dialog (`osascript`)
- **Linux:** `pkexec` pop-up (or `sudo` in a terminal)

```js
import { createGoSeek, ELEVATED_SECTIONS } from "go-seek";

const goSeek = createGoSeek();

const elevated = await goSeek.getElevatedSnapshot({
  // Which locked sections to read (all 10 by default)
  sections: [...ELEVATED_SECTIONS],
  // Friendly message shown on OSes that support it (like macOS)
  reason: "Read full hardware and firmware details for diagnostics",
  // Ask your app's user FIRST before triggering the OS pop-up
  confirm: async () => true,
  // Max time to wait in milliseconds (default: 120000 = 2 minutes)
  timeout: 120000,
  // Remember the answer in memory so we don't keep popping up permission dialogs
  cache: true,
  // Set to true if you want a brand-new check instead of the remembered answer
  forceRefresh: false,
});

console.log(elevated.bios);
console.log(elevated.thermal);

// Forget the remembered answer when you no longer need it
goSeek.clearElevatedCache();
goSeek.dispose();
```

The 10 sections in `ELEVATED_SECTIONS` are:  
`system`, `bios`, `motherboard`, `cpu`, `memory`, `gpu`, `disks`, `usb`, `pci`, `thermal`.

> **Good to know:** If `confirm()` returns `false` or the user clicks **Cancel**, Go-Seek throws a `GoSeekError` with code `"PERMISSION_DENIED"`. It never saves your password!

---

## 6. Watching Your Computer Live (Metrics & Monitoring)

Sometimes you don't just want to know *what* computer parts exist — you want to watch **how hard they are working right now** (like checking your pulse).

### One Quick Pulse Check (`getMetrics`)

```js
const metrics = await goSeek.getMetrics();
```

`metrics` gives you envelopes for these **6 live readings** plus `metadata`:

| Key | What It Measures |
| :--- | :--- |
| `cpu` | How busy the CPU is (`avgLoad`, `currentLoad`, per-core `cpus`). |
| `memory` | RAM usage right now (`total`, `free`, `used`, `available`, etc.). |
| `cpuFrequency` | How fast the CPU cores are running right now (GHz). |
| `cpuTemperature` | How warm the computer is (may be unavailable without sensors or admin access). |
| `diskIO` | How much reading/writing the storage drives are doing. |
| `network` | Bytes received (`rx_bytes`) and sent (`tx_bytes`) per network interface. |
| `metadata` | When the reading was taken (`collectedAt`). |

### Continuous Watching (`startMonitoring`)

Want an update every 2 seconds? Start a monitor! It works like a little radio that announces events:

```js
import { createGoSeek } from "go-seek";

const goSeek = createGoSeek();

// Check every 2000 ms (2 seconds). Minimum allowed is 500 ms!
const monitor = goSeek.startMonitoring({ interval: 2000 });

monitor.on("started", ({ interval }) => {
  console.log(`Watching every ${interval} ms!`);
});

monitor.on("metrics", (sample) => {
  if (sample.cpu?.available) {
    console.log("CPU busy %:", sample.cpu.data.currentLoad);
  }
  if (sample.memory?.available) {
    console.log("Free RAM (bytes):", sample.memory.data.free);
  }
});

monitor.on("error", (err) => {
  console.error("Something went wrong during a check:", err);
});

monitor.on("stopped", () => {
  console.log("Stopped watching.");
});

// Later, when you want to stop:
monitor.stop();
goSeek.dispose();
```

- You can also stop **all** monitors created by a client with `goSeek.stopMonitoring()`.
- Want a monitor by itself without creating a full Go-Seek client? Use `createGoSeekMonitor({ interval: 2000 })`.
- If a check takes longer than the interval, Go-Seek **skips overlapping checks** so it never piles up work.

---

## 7. Checking Your Internet & Network

Every network function works in **two ways**:
1. Directly on a client: `goSeek.lookupDns("example.com")`
2. By itself (standalone import): `import { lookupDns } from "go-seek"`

### 7.1 Local Interfaces & IP Addresses (Your Street Addresses)

These are **instant** (synchronous — no `await` needed!):

```js
import { getBasicNetworkInfo, getIpAddresses } from "go-seek";

// Hostname, OS details, and every network plug with its IPv4/IPv6 addresses
const basic = getBasicNetworkInfo();
console.log("Computer name:", basic.hostname);

// Get only outside-facing (non-loopback) IP addresses
const ips = getIpAddresses({
  family: "all",          // "IPv4", "IPv6", or "all"
  includeInternal: false, // false skips 127.0.0.1 and ::1
});
console.log("IPv4:", ips.ipv4);
console.log("IPv6:", ips.ipv6);
```

### 7.2 DNS — The Internet's Phonebook

```js
import {
  lookupDns,
  getDnsRecords,
  reverseDnsLookup,
  getDnsServers,
  DNS_RECORD_TYPES,
} from "go-seek";

// Turn a website name into IP address(es)
const resolved = await lookupDns("example.com", { all: true });
console.log(resolved.addresses);

// Look up specific phonebook records (supported types are in DNS_RECORD_TYPES:
// "A", "AAAA", "MX", "TXT", "NS", "CNAME", "SOA", "SRV")
const records = await getDnsRecords("example.com", {
  types: ["A", "AAAA", "MX", "TXT"],
});
console.log("A record:", records.records.A);
console.log("All supported types:", DNS_RECORD_TYPES);

// Do the reverse: turn an IP address back into a name
const ptr = await reverseDnsLookup("1.1.1.1");
console.log(ptr.hostnames);

// See which DNS phonebook servers your computer uses (instant, no await!)
const servers = getDnsServers();
console.log(servers);
```

### 7.3 Knocking on Doors — Connectivity Checks

Want to test if a server or website is awake and answering?

```js
import {
  checkTcpConnectivity,
  checkPortAccessibility,
  checkHttpConnectivity,
  checkHttpsConnectivity,
} from "go-seek";

// Knock on a raw TCP door (host + port) and measure how fast it answers
const tcp = await checkTcpConnectivity({ host: "1.1.1.1", port: 443, timeout: 3000 });
console.log(tcp.connected, tcp.status, tcp.latencyMs); // status: "reachable" | "timeout" | "unreachable"

// Quick helper to check if a port is open
const portCheck = await checkPortAccessibility("127.0.0.1", 5432, { timeout: 2000 });
console.log("Port open?", portCheck.accessible);

// Check an HTTP website
const http = await checkHttpConnectivity({ url: "http://example.com", timeout: 4000 });
console.log(http.statusCode, http.ok, http.latencyMs);

// Check an HTTPS website (requires https://)
const https = await checkHttpsConnectivity({ url: "https://example.com", timeout: 5000 });
console.log(https.statusCode, https.connected);
```

### 7.4 Opt-In Public IP & Location

> **Privacy promise:** Go-Seek **never** calls the internet to check your public IP unless you explicitly call these two functions. You can also pass your own server URLs (`ipv4Url`, `ipv6Url`, `geoUrl`).

```js
import { getPublicIp, getPublicNetworkInfo } from "go-seek";

// Ask only for public IPv4
const pubIp = await getPublicIp({ family: "IPv4", timeout: 4000 });
console.log(pubIp.ipv4);

// Ask for public IP plus country, city, ISP, and ASN
const details = await getPublicNetworkInfo({
  includeIpv6: false,
  includeGeo: true,
});
console.log(details.geolocation);
console.log(details.isp);
console.log(details.country);
```

### 7.5 Deep Network Checkup (Advanced Diagnostics)

You can get a big network report using `getAdvancedNetworkInfo({ mode })`:

- **`mode: "basic"`** (default — **11 sections**):  
  `gateway`, `routes`, `dnsConfig`, `wifi`, `linkSpeeds`, `adapters`, `stats`, `connections`, `listeningPorts`, `proxy`, `vpn`
- **`mode: "advanced"`** (**12 sections** — adds `firewall`, best-effort without prompting for admin password):  
  all 11 basic sections **plus** `firewall`

```js
import { getAdvancedNetworkInfo } from "go-seek";

// Collect the 9 basic sections
const basicReport = await getAdvancedNetworkInfo({ mode: "basic" });
console.log(basicReport.gateway);
console.log(basicReport.wifi);

// Or pick just the sections you care about
const quickReport = await getAdvancedNetworkInfo({
  mode: "advanced",
  sections: ["dnsConfig", "wifi", "firewall"],
});
console.log(quickReport.firewall);
```

Each piece is also available as its own helper function:

| Function | What It Tells You |
| :--- | :--- |
| `getDefaultGateway()` | Your router's address (the front door to the internet). |
| `getRoutingTable()` | The map your computer uses to send network packets. |
| `getDnsConfig()` | Your DNS servers and search domains. |
| `getWifiInfo()` | Your active Wi-Fi name (SSID), signal strength, and link speed. |
| `getLinkSpeeds()` | How fast each network plug/Wi-Fi card is connected (Mbps). |
| `getNetworkAdapters()` | Network card maker, driver, MAC address, and hardware info. |
| `getActiveConnections()` | Active TCP/UDP conversations happening right now. |
| `getListeningPorts()` | Open doors on your computer waiting for connections. |
| `getFirewallRules()` | Your firewall status and rules (may say `available: false` without admin rights). |

---

## 8. Using Go-Seek in a Web Browser (`go-seek/browser`)

Remember the **Browser Sandbox** (safety fence)? Websites are **not allowed** to peek at your motherboard, BIOS, hard drives, USB devices, or firewall.

So `go-seek/browser` gives you the **safe facts** browsers are allowed to share — and never crashes when a hint is missing:

```js
import { createBrowserGoSeek } from "go-seek/browser";

const client = createBrowserGoSeek();

const caps = await client.getCapabilities();
const snapshot = await client.getSnapshot();
const sys = await client.getSystemInfo();   // { platform, userAgent }
const cpu = await client.getCpuInfo();      // { logicalCores }
const metrics = await client.getMetrics();  // returns a helpful browser note

console.log(snapshot);
// {
//   system: { available: true, data: { platform: "...", userAgent: "..." } },
//   cpu:    { available: true, data: { logicalCores: 8 } },
//   memory: { available: true/false, data: { approximateDeviceMemoryGB: 8 | null } },
//   metadata: { runtime: "browser", collectedAt: "..." }
// }

client.dispose();
```

---

## 9. Using Go-Seek in Electron Apps

Think of an Electron app like a **restaurant**:

- **Main process (Kitchen):** Has the tools and talks to the computer. **Run `go-seek` here!**
- **Renderer (Dining room):** Shows the buttons and charts to the user. Keep it safe and locked down.
- **Preload script (Serving window):** Passes only the exact answers the screen asks for.

```js
// preload.cjs (with contextIsolation: true, nodeIntegration: false, sandbox: true)
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hostTelemetry", {
  getSnapshot: (sections) => ipcRenderer.invoke("goseek:snapshot", sections),
  getMetrics: () => ipcRenderer.invoke("goseek:metrics"),
});
```

---

## 10. Handling Errors Safely

When you give Go-Seek bad input or something is blocked, it throws a structured **`GoSeekError`** with a clear `.code` so your app can react nicely:

| Error Code | What Happened |
| :--- | :--- |
| `INVALID_INPUT` | You passed something invalid (like port `99999`, an empty hostname, or a string where an array was expected). |
| `PERMISSION_DENIED` | The user declined the permission check (`confirm` returned `false`) or cancelled the OS password pop-up. |
| `UNSUPPORTED_PLATFORM` | That feature does not work on this operating system. |
| `ELEVATED_COLLECTION_FAILED` | Running the elevated helper script failed or timed out. |
| `PUBLIC_NETWORK_ERROR` | The public IP or geolocation server returned an error or unexpected data. |

```js
import { checkTcpConnectivity, isGoSeekError } from "go-seek";

try {
  // Oops! Port 99999 is not a valid port (valid ports are 1 to 65535)
  await checkTcpConnectivity({ host: "127.0.0.1", port: 99999 });
} catch (err) {
  if (isGoSeekError(err)) {
    console.error(`Go-Seek error [${err.code}]: ${err.message}`);
  } else {
    console.error("Other error:", err);
  }
}
```

> **Note about `dispose()`:** If you call a method on a client **after** calling `goSeek.dispose()`, Go-Seek throws a standard `Error` (`"This GoSeek instance has been disposed."`).

---

## 11. Safety & Privacy Rules

Follow these simple golden rules:

1. **Ask only for what you need** — pass a short `sections` list instead of grabbing everything.
2. **Protect private details** — hide or remove serial numbers, MAC addresses, IP addresses, and computer names before sharing or uploading snapshots.
3. **Never pass untrusted text to elevated prompts or system commands.**
4. **Always check `available` first** — `available: false` is completely normal on virtual machines, containers, or restricted accounts.
5. **Clean up when done** — always call `monitor.stop()` and `goSeek.dispose()` when your app closes.

---

## 12. Platform Support & Troubleshooting

| Platform | Hardware Collectors | Elevated Snapshots | Network Diagnostics |
| :--- | :--- | :--- | :--- |
| **Linux** | Full (`/proc`, `/sys`, standard tools) | Supported (`confirm` recommended) | Full |
| **Windows** | Full (Node + PowerShell / WMI) | Supported (`confirm` recommended) | Full |
| **macOS** | Full (Node + `sysctl` / `system_profiler`) | Supported (`confirm` recommended) | Full |
| **Browser** | Safe Web API hints (`go-seek/browser`) | Not available (blocked by browser) | Not available in browser adapter |

### Quick Troubleshooting (Q & A)

- **Why do some fields say `available: false` or `null`?**  
  That's totally normal! Cloud servers, virtual machines (VMs), containers, and normal (non-admin) users often cannot see BIOS serials, temperature sensors, or firewall rules. Always check `if (section?.available)` before reading `section.data`.
- **Why won't my Node.js script exit after `startMonitoring()`?**  
  Make sure you call `monitor.stop()` or `goSeek.dispose()` when your app finishes.
- **Why did `startMonitoring()` throw a `RangeError`?**  
  The fastest allowed interval is **`500` ms** (twice per second) so Go-Seek doesn't slow down your computer.
- **Why did `getSnapshot()` not include installed software?**  
  `"software"` is **opt-in** because listing all installed apps can be slow. Pass `sections: ["software"]` (or include it in your list) whenever you need it!

---

## New in v1.2.0: Extra Tools & CLI

- **Battery & Power (`getBatteryInfo()`):** Check `hasBattery`, `isCharging`, `acConnected`, `percent`, `cycleCount`, and `healthPercent`.
- **Environment Detection (`getEnvironmentInfo()`):** Detect Docker, Kubernetes, Podman, LXC, WSL 1/2, VM hypervisors, CI providers, admin/root elevation, shell, timezone, and locale.
- **Processes (`getProcesses()`, `getTopProcesses({ sortBy, limit })`):** List running processes or grab the top CPU/memory consumers.
- **Privacy Redaction (`redactSnapshot(data, options?)`):** Pure-JS helper (works in Node, Electron, and Browser) that masks or deterministically hashes (`hash: true`) serials, MACs, IPs, hostnames, and usernames.
- **TLS Certificate Inspector (`getTlsCertificate({ host, port?, timeout? })`):** Inspect issuer, subject, SANs, `validFrom`, `validTo`, `daysRemaining`, `expired`, protocol, and cipher.
- **TCP Latency & Jitter (`measureTcpLatency({ host, port, count?, timeout?, intervalMs? })`):** Computes `minMs`, `maxMs`, `avgMs`, `jitterMs`, and `lossPercent`.
- **Proxy & VPN Detection (`getProxyConfig()`, `getVpnInterfaces()`):** Included standalone and inside `getAdvancedNetworkInfo()`.
- **Monitor Threshold Alerts:** Pass `thresholds: { cpu, memory, temperature }` and `alertCooldownMs` to `startMonitoring()` / `createGoSeekMonitor()` to listen for `"alert"` events.
- **Live Throughput & IOPS Rates:** `getNetworkStats()` adds `rx_sec`/`tx_sec` and `getDiskIO()` adds `rIO_sec`/`wIO_sec` on subsequent samples.
- **Multi-Mount Filesystems:** Linux (`/proc/mounts`) and macOS (`df -kP`) now report all local `/dev/` mounts in `getDiskInfo()`.
- **CLI (`npx go-seek`):** See [Section 13 — Command-Line Interface](#13-command-line-interface-go-seek--npx-go-seek) for the full command and flag reference.

---

## 13. Command-Line Interface (`go-seek` / `npx go-seek`)

`go-seek` includes a **zero-dependency CLI** (`bin/go-seek.js` / `src/cli.js`) for inspecting hardware, live metrics, battery, processes, environment, TLS certificates, and network reachability directly from your terminal.

### Running the CLI

```bash
# Run without installing globally
npx go-seek <command> [options]

# Or install globally once
npm install -g go-seek
go-seek <command> [options]
```

### Commands

| Command | Description | Key Flags |
| :--- | :--- | :--- |
| `snapshot` | Collect host snapshot sections | `--sections <list>`, `--redact`, `--json` |
| `metrics` | Show live CPU, memory, temp, disk I/O & network metrics | `--watch`, `--interval <ms>`, `--redact`, `--json` |
| `network` | Collect advanced network info (gateway, Wi-Fi, proxy, VPN, etc.) | `--mode basic \| advanced`, `--redact`, `--json` |
| `battery` | Show battery and AC power status | `--redact`, `--json` |
| `env` | Detect container, WSL, VM/hypervisor, CI & runtime info | `--redact`, `--json` |
| `processes` | List top processes by CPU or memory usage | `--sort cpu \| memory`, `--limit <n>`, `--redact`, `--json` |
| `tls <host>` | Inspect remote TLS/SSL certificate details (supports hostnames and IPv4/IPv6 literals) | `--port <n>`, `--timeout <ms>`, `--redact`, `--json` |
| `check <target>` | Check HTTP(S) URL, `host:port`, or `[ipv6]:port` TCP reachability | `--timeout <ms>`, `--redact`, `--json` |

### Options & Flags

| Flag | Default | Details & Validation |
| :--- | :--- | :--- |
| `--sections <list>` | Default sections | Comma-separated snapshot sections (e.g. `system,cpu,memory,battery`) |
| `--mode <mode>` | `basic` | Network mode: `basic` or `advanced` (invalid values exit `1`) |
| `--watch` | `false` | Stream newline-delimited JSON metrics continuously (`metrics` command) |
| `--interval <ms>` | `2000` | Polling interval in ms for `--watch` (minimum `500` ms) |
| `--sort <field>` | `cpu` | Process sort field: `cpu` or `memory` (invalid values exit `1`) |
| `--limit <n>` | `10` | Maximum number of processes to return |
| `--port <n>` | `443` | Target port for `tls <host>` |
| `--timeout <ms>` | `5000` | Network / TLS timeout in ms (minimum `100` ms) |
| `--redact` | `false` | Mask sensitive identifiers (IPs, MACs, serials, UUIDs, hostnames, usernames) |
| `--json` | `false` | Print formatted JSON output (commands emit JSON by default) |
| `-v`, `--version` | — | Print installed `go-seek` version |
| `-h`, `--help` | — | Print usage help |

### Examples

```bash
# 1. Host snapshot with privacy redaction
npx go-seek snapshot --sections system,cpu,memory,network --redact

# 2. One-shot metrics or live streaming every 1 second
npx go-seek metrics
npx go-seek metrics --watch --interval 1000 --redact

# 3. Advanced network diagnostics (includes firewall rules)
npx go-seek network --mode advanced --redact

# 4. Battery, environment, and top memory-consuming processes
npx go-seek battery
npx go-seek env
npx go-seek processes --sort memory --limit 5

# 5. TLS/SSL certificate inspection (hostname or IP literal)
npx go-seek tls example.com --port 443 --timeout 5000
npx go-seek tls 127.0.0.1 --port 8443

# 6. Connectivity checks (HTTP/HTTPS URL, host:port, or bracketed [ipv6]:port)
npx go-seek check https://example.com --timeout 5000
npx go-seek check 127.0.0.1:5432 --redact
npx go-seek check [::1]:8080
```

> **Note:** For IPv6 TCP targets in `go-seek check`, wrap the address in brackets (`[ipv6]:port`, e.g. `[::1]:8080`). Unbracketed IPv6 literals are rejected with exit code `1`.

### Exit Codes

| Exit Code | Meaning |
| :--- | :--- |
| `0` | Success (and reachable target for `check`) |
| `1` | Unknown command, invalid flag/option value, unreachable `check` target, or runtime error |
