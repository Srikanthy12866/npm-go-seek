import dns from "node:dns/promises";
import os from "node:os";
import { join } from "node:path";
import { asErrorInfo, createGoSeekError } from "../errors.js";
import { getNativeProvider } from "../native/index.js";
import { readDir, readText, runCommand, toArray } from "../native/helpers.js";

export const BASIC_ADVANCED_NETWORK_SECTIONS = Object.freeze([
  "gateway",
  "routes",
  "dnsConfig",
  "wifi",
  "linkSpeeds",
  "adapters",
  "stats",
  "connections",
  "listeningPorts",
  "proxy",
  "vpn"
]);

export const ALL_ADVANCED_NETWORK_SECTIONS = Object.freeze([
  ...BASIC_ADVANCED_NETWORK_SECTIONS,
  "firewall"
]);

/**
 * Convert a little-endian 8-char hex IPv4 from `/proc/net/route` into dotted-quad notation.
 * @param {string} hex
 * @returns {string}
 */
export function hexToIpv4(hex) {
  if (!/^[0-9a-fA-F]{8}$/.test(hex)) return "";
  const bytes = [
    parseInt(hex.slice(6, 8), 16),
    parseInt(hex.slice(4, 6), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(0, 2), 16)
  ];
  return bytes.join(".");
}

/**
 * Parse `/proc/net/route` into route entries.
 * @param {string} text
 */
export function parseProcNetRoute(text) {
  const routes = [];
  for (const line of text.split(/\r?\n/).slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 8) continue;
    const iface = cols[0];
    const destination = hexToIpv4(cols[1]);
    const gateway = hexToIpv4(cols[2]);
    const flags = parseInt(cols[3], 16);
    const metric = Number(cols[6] ?? 0);
    const mask = hexToIpv4(cols[7]);
    routes.push({
      interface: iface,
      destination,
      gateway,
      mask,
      metric,
      isDefault: destination === "0.0.0.0" && (flags & 0x2) !== 0
    });
  }
  return routes;
}

/**
 * Parse `ip route show default` output on Linux.
 * @param {string} text
 */
export function parseLinuxDefaultRoute(text) {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("default")) continue;
    const viaMatch = trimmed.match(/\bvia\s+(\S+)/);
    const devMatch = trimmed.match(/\bdev\s+(\S+)/);
    const metricMatch = trimmed.match(/\bmetric\s+(\d+)/);
    return {
      gateway: viaMatch ? viaMatch[1] : null,
      interface: devMatch ? devMatch[1] : null,
      metric: metricMatch ? Number(metricMatch[1]) : null
    };
  }
  return null;
}

/**
 * Parse `route -n get default` output on macOS.
 * @param {string} text
 */
export function parseMacOsRouteGet(text) {
  /** @type {Record<string, string>} */
  const map = {};
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    map[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
  }
  if (!map.gateway && !map.interface) return null;
  return {
    gateway: map.gateway ?? null,
    interface: map.interface ?? null,
    metric: null
  };
}

/**
 * Parse `/etc/resolv.conf` into nameservers and search domains.
 * @param {string} text
 */
export function parseResolvConf(text) {
  /** @type {string[]} */
  const servers = [];
  /** @type {string[]} */
  const searchDomains = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/[#;].*$/, "").trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === "nameserver" && parts[1]) {
      servers.push(parts[1]);
    } else if ((parts[0] === "search" || parts[0] === "domain") && parts.length > 1) {
      searchDomains.push(...parts.slice(1));
    }
  }
  return { servers, searchDomains };
}

/**
 * Split an nmcli terse-mode line on unescaped colons and unescape `\\` and `\:`.
 * @param {string} line
 * @returns {string[]}
 */
function splitNmcliFields(line) {
  /** @type {string[]} */
  const fields = [];
  let current = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\\" && i + 1 < line.length) {
      const next = line[i + 1];
      if (next === ":" || next === "\\") {
        current += next;
        i++;
        continue;
      }
    }
    if (ch === ":") {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

/**
 * Parse `nmcli -t -f ACTIVE,SSID,SIGNAL,RATE,DEVICE dev wifi` output on Linux.
 * Handles nmcli terse-mode escaped colons (`\:`) and backslashes (`\\`) inside field values such as SSIDs.
 * @param {string} text
 */
export function parseNmcliWifi(text) {
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [active, ssid, signal, rate, device] = splitNmcliFields(line);
    if (active === "yes") {
      const parsedSignal = signal !== undefined && signal !== "" ? Number(signal) : NaN;
      const rateMatch = String(rate ?? "").match(/([\d.]+)/);
      return {
        connected: true,
        interface: device || null,
        ssid: ssid || null,
        signalStrength: Number.isFinite(parsedSignal) ? parsedSignal : null,
        linkSpeedMbps: rateMatch ? Number(rateMatch[1]) : null
      };
    }
  }
  return { connected: false, interface: null, ssid: null, signalStrength: null, linkSpeedMbps: null };
}

/**
 * Parse macOS `ifconfig` output into per-interface link speed and link status entries.
 * Reads the `status:` line (`active`/`inactive`) instead of assuming `"up"`.
 * @param {string} text
 */
export function parseMacOsIfconfigLinkSpeeds(text) {
  /** @type {Array<{ interface: string, type: string, status: string, linkSpeedMbps: number | null }>} */
  const results = [];
  /** @type {{ interface: string, type: string, status: string, linkSpeedMbps: number | null } | null} */
  let current = null;

  const flush = () => {
    if (current) {
      results.push(current);
      current = null;
    }
  };

  for (const line of text.split(/\r?\n/)) {
    const ifaceMatch = line.match(/^([a-zA-Z0-9._-]+):\s+/);
    if (ifaceMatch) {
      flush();
      current = {
        interface: ifaceMatch[1],
        type: ifaceMatch[1] === "lo0" ? "loopback" : "unknown",
        status: "unknown",
        linkSpeedMbps: null
      };
      continue;
    }
    if (!current) continue;
    if (line.includes("media:")) {
      const gbps = line.match(/(\d+(?:\.\d+)?)Gbase/i);
      const mbps = line.match(/(\d+(?:\.\d+)?)base/i);
      current.linkSpeedMbps = gbps ? Number(gbps[1]) * 1000 : (mbps ? Number(mbps[1]) : null);
      if (current.type !== "loopback") {
        current.type = /autoselect/i.test(line) ? "ethernet" : "unknown";
      }
    } else if (line.includes("status:")) {
      const statusMatch = line.match(/status:\s*(\S+)/i);
      const rawStatus = statusMatch ? statusMatch[1].toLowerCase() : "";
      current.status = rawStatus === "active" ? "up" : (rawStatus === "inactive" ? "down" : rawStatus || "unknown");
    }
  }
  flush();

  return results.filter((entry) => entry.linkSpeedMbps !== null || entry.status !== "unknown");
}

/**
 * Parse `netsh wlan show interfaces` output on Windows.
 * @param {string} text
 */
export function parseWindowsNetshWifi(text) {
  /** @type {Array<Record<string, string>>} */
  const blocks = [];
  /** @type {Record<string, string> | null} */
  let current = null;

  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (!key) continue;
    if (key === "name") {
      if (current && "name" in current) {
        blocks.push(current);
        current = {};
      } else if (!current) {
        current = {};
      }
      current[key] = val;
      continue;
    }
    if (!current) current = {};
    if (!(key in current)) current[key] = val;
  }
  if (current) blocks.push(current);

  const parsed = blocks.map((fields) => {
    const connected = (fields.state ?? "").toLowerCase() === "connected";
    const signalMatch = (fields.signal ?? "").match(/(\d+)/);
    const rxSpeedMatch = (fields["receive rate (mbps)"] ?? "").match(/([\d.]+)/);
    const txSpeedMatch = (fields["transmit rate (mbps)"] ?? "").match(/([\d.]+)/);
    return {
      connected,
      interface: fields.name ?? null,
      ssid: fields.ssid ?? null,
      signalStrength: signalMatch ? Number(signalMatch[1]) : null,
      linkSpeedMbps: rxSpeedMatch ? Number(rxSpeedMatch[1]) : (txSpeedMatch ? Number(txSpeedMatch[1]) : null)
    };
  });

  return (
    parsed.find((item) => item.connected) ??
    parsed[0] ?? {
      connected: false,
      interface: null,
      ssid: null,
      signalStrength: null,
      linkSpeedMbps: null
    }
  );
}

/**
 * Split a `host:port` or `[ipv6]:port` address token into `{ address, port }`.
 * @param {string} endpoint
 */
export function parseEndpoint(endpoint) {
  const value = endpoint.trim();
  if (value.startsWith("[")) {
    const idx = value.lastIndexOf("]:");
    if (idx !== -1) {
      const portStr = value.slice(idx + 2);
      const port = portStr === "" || portStr === "*" ? null : Number(portStr);
      return {
        address: value.slice(1, idx),
        port: port !== null && Number.isFinite(port) ? port : null
      };
    }
  }
  const lastColon = value.lastIndexOf(":");
  if (lastColon === -1) return { address: value, port: null };
  const portStr = value.slice(lastColon + 1);
  const port = portStr === "" || portStr === "*" ? null : Number(portStr);
  return {
    address: value.slice(0, lastColon),
    port: port !== null && Number.isFinite(port) ? port : null
  };
}

/**
 * Parse Linux `ss -tunaH` output into normalized socket connection entries.
 * @param {string} text
 */
export function parseSsConnections(text) {
  const entries = [];
  for (const line of text.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 6) continue;
    const protocol = cols[0].toLowerCase();
    const state = cols[1].toUpperCase();
    const local = parseEndpoint(cols[4]);
    const remote = parseEndpoint(cols[5]);
    entries.push({
      protocol,
      state,
      localAddress: local.address,
      localPort: local.port,
      remoteAddress: remote.address,
      remotePort: remote.port
    });
  }
  return entries;
}

/**
 * Parse macOS/BSD `netstat -an` output into normalized socket connection entries.
 * @param {string} text
 */
export function parseNetstatConnections(text) {
  const entries = [];
  for (const line of text.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 5) continue;
    const proto = cols[0].toLowerCase();
    if (!proto.startsWith("tcp") && !proto.startsWith("udp")) continue;
    const splitDotEndpoint = (/** @type {string} */ token) => {
      const idx = token.lastIndexOf(".");
      if (idx === -1) return { address: token, port: null };
      const portStr = token.slice(idx + 1);
      const port = portStr === "" || portStr === "*" ? null : Number(portStr);
      return {
        address: token.slice(0, idx),
        port: port !== null && Number.isFinite(port) ? port : null
      };
    };
    const local = splitDotEndpoint(cols[3]);
    const remote = splitDotEndpoint(cols[4]);
    const state = cols[5] ? cols[5].toUpperCase() : (proto.startsWith("udp") ? "UNCONN" : "UNKNOWN");
    entries.push({
      protocol: proto,
      state,
      localAddress: local.address,
      localPort: local.port,
      remoteAddress: remote.address,
      remotePort: remote.port
    });
  }
  return entries;
}

/**
 * Run a PowerShell script returning JSON on Windows.
 * @param {string} script
 * @returns {Promise<unknown>}
 */
async function runPowerShellJson(script) {
  const out = await runCommand(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", `${script} | ConvertTo-Json -Depth 4 -Compress`],
    { timeout: 15_000 }
  );
  const trimmed = out.trim();
  return trimmed ? JSON.parse(trimmed) : null;
}

/**
 * Get the host's default network gateway.
 */
export async function getDefaultGateway() {
  const platform = process.platform;
  if (platform === "linux") {
    try {
      const out = await runCommand("ip", ["route", "show", "default"]);
      const parsed = parseLinuxDefaultRoute(out);
      if (parsed) return parsed;
    } catch {
      // Fallback to /proc/net/route
    }
    const proc = await readText("/proc/net/route");
    if (proc) {
      const def = parseProcNetRoute(proc).find((r) => r.isDefault);
      if (def) return { gateway: def.gateway, interface: def.interface, metric: def.metric };
    }
    return { gateway: null, interface: null, metric: null };
  }

  if (platform === "darwin") {
    const out = await runCommand("route", ["-n", "get", "default"]);
    return parseMacOsRouteGet(out) ?? { gateway: null, interface: null, metric: null };
  }

  if (platform === "win32") {
    const raw = toArray(
      /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
        await runPowerShellJson(
          "Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1 NextHop, InterfaceAlias, RouteMetric"
        )
      )
    );
    const first = raw[0];
    return {
      gateway: first?.NextHop ? String(first.NextHop) : null,
      interface: first?.InterfaceAlias ? String(first.InterfaceAlias) : null,
      metric: first?.RouteMetric !== undefined ? Number(first.RouteMetric) : null
    };
  }

  throw createGoSeekError(`Default gateway lookup is not supported on platform: ${platform}`, {
    code: "UNSUPPORTED_PLATFORM"
  });
}

/**
 * Get the host's routing table.
 */
export async function getRoutingTable() {
  const platform = process.platform;
  if (platform === "linux") {
    try {
      const out = await runCommand("ip", ["-j", "route", "show"]);
      const parsed = JSON.parse(out);
      if (Array.isArray(parsed)) {
        return parsed.map((r) => ({
          destination: String(r.dst ?? ""),
          gateway: r.gateway ? String(r.gateway) : null,
          interface: r.dev ? String(r.dev) : null,
          protocol: r.protocol ? String(r.protocol) : null,
          metric: typeof r.metric === "number" ? r.metric : null,
          isDefault: r.dst === "default"
        }));
      }
    } catch {
      // Fallback to /proc/net/route
    }
    const proc = await readText("/proc/net/route");
    return proc ? parseProcNetRoute(proc) : [];
  }

  if (platform === "darwin") {
    const out = await runCommand("netstat", ["-rn"]);
    const routes = [];
    for (const line of out.split(/\r?\n/)) {
      const cols = line.trim().split(/\s+/);
      if (cols.length < 4 || cols[0] === "Destination" || cols[0] === "Routing" || cols[0].startsWith("Internet")) {
        continue;
      }
      routes.push({
        destination: cols[0],
        gateway: cols[1],
        flags: cols[2],
        interface: cols[3],
        isDefault: cols[0] === "default"
      });
    }
    return routes;
  }

  if (platform === "win32") {
    const raw = toArray(
      /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
        await runPowerShellJson(
          "Get-NetRoute -ErrorAction SilentlyContinue | Select-Object DestinationPrefix, NextHop, InterfaceAlias, RouteMetric, AddressFamily"
        )
      )
    );
    return raw.map((r) => ({
      destination: String(r.DestinationPrefix ?? ""),
      gateway: r.NextHop ? String(r.NextHop) : null,
      interface: r.InterfaceAlias ? String(r.InterfaceAlias) : null,
      metric: r.RouteMetric !== undefined ? Number(r.RouteMetric) : null,
      isDefault: r.DestinationPrefix === "0.0.0.0/0" || r.DestinationPrefix === "::/0"
    }));
  }

  throw createGoSeekError(`Routing table lookup is not supported on platform: ${platform}`, {
    code: "UNSUPPORTED_PLATFORM"
  });
}

/**
 * Get DNS server configuration (servers + search domains).
 */
export async function getDnsConfig() {
  const nodeServers = dns.getServers();
  /** @type {string[]} */
  let searchDomains = [];

  if (process.platform === "linux" || process.platform === "darwin") {
    const resolv = await readText("/etc/resolv.conf");
    if (resolv) {
      const parsed = parseResolvConf(resolv);
      searchDomains = parsed.searchDomains;
      if (nodeServers.length === 0 && parsed.servers.length > 0) {
        return { servers: parsed.servers, searchDomains };
      }
    }
  } else if (process.platform === "win32") {
    try {
      const raw = toArray(
        /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
          await runPowerShellJson(
            "Get-DnsClient -ErrorAction SilentlyContinue | Where-Object { $_.ConnectionSpecificSuffix } | Select-Object ConnectionSpecificSuffix"
          )
        )
      );
      searchDomains = [...new Set(raw.map((r) => String(r.ConnectionSpecificSuffix ?? "")).filter(Boolean))];
    } catch {
      // Best-effort search domains
    }
  }

  return { servers: nodeServers, searchDomains };
}

/**
 * Get Wi-Fi SSID, signal strength, and link speed (when connected to Wi-Fi).
 */
export async function getWifiInfo() {
  const platform = process.platform;
  if (platform === "linux") {
    try {
      const out = await runCommand("nmcli", ["-t", "-f", "ACTIVE,SSID,SIGNAL,RATE,DEVICE", "dev", "wifi"]);
      return parseNmcliWifi(out);
    } catch {
      const wireless = await readText("/proc/net/wireless");
      if (wireless) {
        const lines = wireless.split(/\r?\n/).slice(2).filter((l) => l.includes(":"));
        if (lines.length > 0) {
          const [ifacePart, rest] = lines[0].split(":");
          const cols = rest.trim().split(/\s+/);
          return {
            connected: true,
            interface: ifacePart.trim(),
            ssid: null,
            signalStrength: cols[2] ? Number(cols[2].replace(".", "")) : null,
            linkSpeedMbps: null
          };
        }
      }
      return { connected: false, interface: null, ssid: null, signalStrength: null, linkSpeedMbps: null };
    }
  }

  if (platform === "win32") {
    const out = await runCommand("netsh", ["wlan", "show", "interfaces"]);
    return parseWindowsNetshWifi(out);
  }

  if (platform === "darwin") {
    const out = await runCommand("system_profiler", ["SPAirPortDataType", "-json"]);
    const data = JSON.parse(out);
    const items = toArray(data?.SPAirPortDataType);
    for (const item of items) {
      const ifaces = toArray(item?.spairport_airport_interfaces);
      for (const iface of ifaces) {
        const current = iface?.spairport_current_network_information;
        if (current) {
          const signalStr = String(current.spairport_signal_noise ?? "");
          const signalMatch = signalStr.match(/(-?\d+)/);
          return {
            connected: true,
            interface: iface._name ? String(iface._name) : null,
            ssid: current._name ? String(current._name) : null,
            signalStrength: signalMatch ? Number(signalMatch[1]) : null,
            linkSpeedMbps: current.spairport_network_rate ? Number(current.spairport_network_rate) : null
          };
        }
      }
    }
    return { connected: false, interface: null, ssid: null, signalStrength: null, linkSpeedMbps: null };
  }

  return { connected: false, interface: null, ssid: null, signalStrength: null, linkSpeedMbps: null };
}

/**
 * Get Ethernet and Wi-Fi link speeds per interface.
 */
export async function getLinkSpeeds() {
  const platform = process.platform;
  if (platform === "linux") {
    const base = "/sys/class/net";
    const names = await readDir(base).catch(() => []);
    const results = [];
    for (const name of names) {
      const [speedRaw, operstateRaw, wirelessCheck] = await Promise.all([
        readText(join(base, name, "speed")),
        readText(join(base, name, "operstate")),
        readDir(join(base, name, "wireless")).then(() => true).catch(() => false)
      ]);
      const speedNum = speedRaw !== null ? Number(speedRaw.trim()) : null;
      results.push({
        interface: name,
        type: wirelessCheck ? "wifi" : (name === "lo" ? "loopback" : "ethernet"),
        status: operstateRaw?.trim() ?? "unknown",
        linkSpeedMbps: speedNum !== null && Number.isFinite(speedNum) && speedNum > 0 ? speedNum : null
      });
    }
    return results;
  }

  if (platform === "win32") {
    const raw = toArray(
      /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
        await runPowerShellJson(
          "Get-NetAdapter -ErrorAction SilentlyContinue | Select-Object Name, Status, LinkSpeed, MediaType"
        )
      )
    );
    return raw.map((item) => {
      const speedStr = String(item.LinkSpeed ?? "");
      const gbps = speedStr.match(/([\d.]+)\s*Gbps/i);
      const mbps = speedStr.match(/([\d.]+)\s*Mbps/i);
      const linkSpeedMbps = gbps ? Number(gbps[1]) * 1000 : (mbps ? Number(mbps[1]) : null);
      return {
        interface: String(item.Name ?? ""),
        type: /802\.11|wireless|wi-fi/i.test(`${item.MediaType ?? ""} ${item.Name ?? ""}`) ? "wifi" : "ethernet",
        status: String(item.Status ?? "unknown").toLowerCase(),
        linkSpeedMbps
      };
    });
  }

  if (platform === "darwin") {
    const out = await runCommand("ifconfig", []);
    return parseMacOsIfconfigLinkSpeeds(out);
  }

  return [];
}

/**
 * Get network adapter manufacturer, driver, and hardware metadata.
 */
export async function getNetworkAdapters() {
  const platform = process.platform;
  if (platform === "linux") {
    const base = "/sys/class/net";
    const names = await readDir(base).catch(() => []);
    const adapters = [];
    for (const name of names) {
      const [uevent, vendor, device, mac, speedRaw] = await Promise.all([
        readText(join(base, name, "device", "uevent")),
        readText(join(base, name, "device", "vendor")),
        readText(join(base, name, "device", "device")),
        readText(join(base, name, "address")),
        readText(join(base, name, "speed"))
      ]);
      const driverMatch = uevent?.match(/^DRIVER=(.+)$/m);
      const speedNum = speedRaw !== null ? Number(speedRaw.trim()) : null;
      adapters.push({
        interface: name,
        mac: mac?.trim() ?? "",
        manufacturer: vendor?.trim() ?? null,
        deviceId: device?.trim() ?? null,
        driver: driverMatch ? driverMatch[1].trim() : null,
        linkSpeedMbps: speedNum !== null && Number.isFinite(speedNum) && speedNum > 0 ? speedNum : null
      });
    }
    return adapters;
  }

  if (platform === "win32") {
    const raw = toArray(
      /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
        await runPowerShellJson(
          "Get-NetAdapter -ErrorAction SilentlyContinue | Select-Object Name, InterfaceDescription, MacAddress, Status, LinkSpeed, DriverDescription, DriverVersion, DriverProvider"
        )
      )
    );
    return raw.map((item) => ({
      interface: String(item.Name ?? ""),
      description: String(item.InterfaceDescription ?? ""),
      mac: String(item.MacAddress ?? ""),
      manufacturer: item.DriverProvider ? String(item.DriverProvider) : null,
      driver: item.DriverDescription ? String(item.DriverDescription) : null,
      driverVersion: item.DriverVersion ? String(item.DriverVersion) : null,
      status: String(item.Status ?? "").toLowerCase(),
      linkSpeed: item.LinkSpeed ? String(item.LinkSpeed) : null
    }));
  }

  if (platform === "darwin") {
    const out = await runCommand("system_profiler", ["SPNetworkDataType", "-json"]);
    const data = JSON.parse(out);
    const items = toArray(data?.SPNetworkDataType);
    return items.map((item) => ({
      interface: String(item.interface ?? item._name ?? ""),
      description: String(item._name ?? ""),
      type: item.type ? String(item.type) : null,
      mac: item.Ethernet?.["MAC Address"] ? String(item.Ethernet["MAC Address"]) : "",
      manufacturer: item.hardware ? String(item.hardware) : null,
      driver: null
    }));
  }

  return [];
}

/**
 * Get active network connections (TCP/UDP).
 */
export async function getActiveConnections() {
  const platform = process.platform;
  if (platform === "linux") {
    const out = await runCommand("ss", ["-tunaH"]);
    return parseSsConnections(out);
  }
  if (platform === "darwin") {
    const out = await runCommand("netstat", ["-an"]);
    return parseNetstatConnections(out);
  }
  if (platform === "win32") {
    const raw = toArray(
      /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
        await runPowerShellJson(
          "Get-NetTCPConnection -ErrorAction SilentlyContinue | Select-Object @{N='State';E={$_.State.ToString()}}, LocalAddress, LocalPort, RemoteAddress, RemotePort"
        )
      )
    );
    return raw.map((c) => ({
      protocol: "tcp",
      state: String(c.State ?? "UNKNOWN").toUpperCase(),
      localAddress: String(c.LocalAddress ?? ""),
      localPort: Number(c.LocalPort ?? 0),
      remoteAddress: String(c.RemoteAddress ?? ""),
      remotePort: Number(c.RemotePort ?? 0)
    }));
  }
  return [];
}

/**
 * Get listening TCP/UDP ports on the host.
 */
export async function getListeningPorts() {
  const platform = process.platform;
  if (platform === "linux") {
    const out = await runCommand("ss", ["-tulnH"]);
    return parseSsConnections(out);
  }
  const connections = await getActiveConnections();
  return connections.filter((c) => c.state === "LISTEN" || c.state === "LISTENING");
}

/**
 * Get firewall rules in best-effort mode without prompting for user approval.
 * If OS permissions restrict access, throws an error that is captured in `{ available: false, error }`.
 */
export async function getFirewallRules() {
  const platform = process.platform;
  if (platform === "linux") {
    try {
      const out = await runCommand("ufw", ["status", "verbose"]);
      return { backend: "ufw", raw: out.trim() };
    } catch {
      try {
        const out = await runCommand("nft", ["list", "ruleset"]);
        return { backend: "nftables", raw: out.trim() };
      } catch {
        const out = await runCommand("iptables", ["-S"]);
        return { backend: "iptables", raw: out.trim() };
      }
    }
  }

  if (platform === "darwin") {
    const state = await runCommand("/usr/libexec/ApplicationFirewall/socketfilterfw", ["--getglobalstate"]);
    const apps = await runCommand("/usr/libexec/ApplicationFirewall/socketfilterfw", ["--listapps"]).catch(() => "");
    return {
      backend: "socketfilterfw",
      globalState: state.trim(),
      apps: apps.trim()
    };
  }

  if (platform === "win32") {
    const raw = toArray(
      /** @type {Record<string, unknown> | Record<string, unknown>[] | null} */ (
        await runPowerShellJson(
          "Get-NetFirewallRule -Enabled True -ErrorAction Stop | Select-Object -First 100 DisplayName, @{N='Direction';E={$_.Direction.ToString()}}, @{N='Action';E={$_.Action.ToString()}}, @{N='Profile';E={$_.Profile.ToString()}}"
        )
      )
    );
    return {
      backend: "windows-firewall",
      rules: raw.map((r) => ({
        name: String(r.DisplayName ?? ""),
        direction: String(r.Direction ?? ""),
        action: String(r.Action ?? ""),
        profile: String(r.Profile ?? "")
      }))
    };
  }

  throw createGoSeekError(`Firewall inspection is not supported on platform: ${platform}`, {
    code: "UNSUPPORTED_PLATFORM"
  });
}

/**
 * Parse macOS `scutil --proxy` output into normalized proxy settings.
 * @param {string} text
 */
export function parseMacOsScutilProxy(text) {
  /** @type {Record<string, string>} */
  const map = {};
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  const httpProxy = map.HTTPEnable === "1" && map.HTTPProxy
    ? `http://${map.HTTPProxy}${map.HTTPPort ? `:${map.HTTPPort}` : ""}`
    : null;
  const httpsProxy = map.HTTPSEnable === "1" && map.HTTPSProxy
    ? `http://${map.HTTPSProxy}${map.HTTPSPort ? `:${map.HTTPSPort}` : ""}`
    : null;
  const socksProxy = map.SOCKSEnable === "1" && map.SOCKSProxy
    ? `socks://${map.SOCKSProxy}${map.SOCKSPort ? `:${map.SOCKSPort}` : ""}`
    : null;
  return {
    enabled: Boolean(httpProxy || httpsProxy || socksProxy),
    httpProxy,
    httpsProxy,
    socksProxy,
    noProxy: null,
    source: "scutil"
  };
}

/**
 * Parse Windows Internet Settings registry proxy payload into normalized proxy settings.
 * @param {unknown} raw
 */
export function parseWindowsProxySettings(raw) {
  const obj = raw && typeof raw === "object" ? /** @type {Record<string, unknown>} */ (raw) : {};
  const enabled = Number(obj.ProxyEnable ?? 0) === 1;
  const server = typeof obj.ProxyServer === "string" && obj.ProxyServer.trim()
    ? obj.ProxyServer.trim()
    : null;
  const bypass = typeof obj.ProxyOverride === "string" && obj.ProxyOverride.trim()
    ? obj.ProxyOverride.trim()
    : null;
  let httpProxy = null;
  let httpsProxy = null;
  let socksProxy = null;
  if (enabled && server) {
    if (server.includes("=")) {
      for (const part of server.split(";")) {
        const eqIdx = part.indexOf("=");
        if (eqIdx <= 0) continue;
        const proto = part.slice(0, eqIdx).trim().toLowerCase();
        const addr = part.slice(eqIdx + 1).trim();
        if (!addr) continue;
        if (proto === "http") httpProxy = addr;
        else if (proto === "https") httpsProxy = addr;
        else if (proto === "socks") socksProxy = addr;
      }
    } else {
      httpProxy = server;
      httpsProxy = server;
    }
  }
  return {
    enabled: Boolean(enabled && (httpProxy || httpsProxy || socksProxy)),
    httpProxy,
    httpsProxy,
    socksProxy,
    noProxy: bypass,
    source: "windows-registry"
  };
}

/**
 * Read active proxy configuration from environment variables, falling back to OS settings.
 */
export async function getProxyConfig() {
  const httpProxy = process.env.HTTP_PROXY || process.env.http_proxy || null;
  const httpsProxy = process.env.HTTPS_PROXY || process.env.https_proxy || null;
  const socksProxy = process.env.ALL_PROXY || process.env.all_proxy || null;
  const noProxy = process.env.NO_PROXY || process.env.no_proxy || null;

  if (httpProxy || httpsProxy || socksProxy) {
    return {
      enabled: true,
      httpProxy,
      httpsProxy,
      socksProxy,
      noProxy,
      source: "env"
    };
  }

  if (process.platform === "darwin") {
    try {
      const out = await runCommand("scutil", ["--proxy"]);
      const parsed = parseMacOsScutilProxy(out);
      if (parsed.enabled) return { ...parsed, noProxy };
    } catch {
      // ignore
    }
  } else if (process.platform === "win32") {
    try {
      const raw = await runPowerShellJson(
        "Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -ErrorAction SilentlyContinue | Select-Object ProxyEnable, ProxyServer, ProxyOverride"
      );
      const parsed = parseWindowsProxySettings(raw);
      if (parsed.enabled) return { ...parsed, noProxy: parsed.noProxy ?? noProxy };
    } catch {
      // ignore
    }
  }

  return {
    enabled: false,
    httpProxy: null,
    httpsProxy: null,
    socksProxy: null,
    noProxy,
    source: "none"
  };
}

const VPN_IFACE_PATTERN = /^(tun|tap|wg|utun|ppp|vpn|tailscale|zt|nordlynx|proton|ipsec)\d*/i;

/**
 * Detect likely VPN/tunnel interfaces from an `os.networkInterfaces()` map.
 * @param {NodeJS.Dict<os.NetworkInterfaceInfo[]>} interfaces
 */
export function detectVpnInterfaces(interfaces) {
  /** @type {Array<{ name: string, addresses: string[], type: string }>} */
  const matches = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries || entries.length === 0) continue;
    if (!VPN_IFACE_PATTERN.test(name)) continue;
    const addresses = entries.filter((e) => !e.internal).map((e) => e.address);
    if (addresses.length === 0) continue;
    if (/^utun/i.test(name) && !addresses.some((addr) => !/^(fe80:|169\.254\.)/i.test(addr))) {
      continue;
    }
    let type = "tunnel";
    if (/^wg/i.test(name)) type = "wireguard";
    else if (/^tailscale/i.test(name)) type = "tailscale";
    else if (/^zt/i.test(name)) type = "zerotier";
    else if (/^(tun|tap)/i.test(name)) type = "openvpn/tun";
    else if (/^utun/i.test(name)) type = "macos-utun";
    else if (/^ppp/i.test(name)) type = "ppp";
    matches.push({ name, addresses, type });
  }
  return {
    active: matches.length > 0,
    interfaces: matches
  };
}

/**
 * Detect active VPN/tunnel network interfaces on the current host.
 */
export async function getVpnInterfaces() {
  return detectVpnInterfaces(os.networkInterfaces());
}

/**
 * Collect Section 6 advanced network information in either `"basic"` (no admin permissions)
 * or `"advanced"` (includes permission-dependent features like firewall rules, best-effort,
 * with no user-approval prompt).
 * @param {{
 *   mode?: "basic" | "advanced",
 *   sections?: readonly string[]
 * }} [options]
 */
export async function getAdvancedNetworkInfo(options = {}) {
  const { mode = "basic", sections } = options;

  if (mode !== "basic" && mode !== "advanced") {
    throw createGoSeekError('Expected mode to be "basic" or "advanced".', {
      code: "INVALID_INPUT"
    });
  }

  const defaultSections = mode === "advanced"
    ? ALL_ADVANCED_NETWORK_SECTIONS
    : BASIC_ADVANCED_NETWORK_SECTIONS;

  if (sections !== undefined && !Array.isArray(sections)) {
    throw createGoSeekError("Expected sections to be an array of section names.", {
      code: "INVALID_INPUT"
    });
  }

  const selected = sections ? [...new Set(sections)] : [...defaultSections];
  if (selected.length === 0) {
    throw createGoSeekError("Expected at least one advanced network section.", {
      code: "INVALID_INPUT"
    });
  }

  const native = getNativeProvider();

  /** @type {Record<string, () => Promise<unknown>>} */
  const collectors = {
    gateway: () => getDefaultGateway(),
    routes: () => getRoutingTable(),
    dnsConfig: () => getDnsConfig(),
    wifi: () => getWifiInfo(),
    linkSpeeds: () => getLinkSpeeds(),
    adapters: () => getNetworkAdapters(),
    stats: () => native.getNetworkStats(),
    connections: () => getActiveConnections(),
    listeningPorts: () => getListeningPorts(),
    proxy: () => getProxyConfig(),
    vpn: () => getVpnInterfaces(),
    firewall: () => getFirewallRules()
  };

  for (const name of selected) {
    if (!collectors[name]) {
      throw createGoSeekError(
        `Unknown advanced network section "${name}". Supported: ${ALL_ADVANCED_NETWORK_SECTIONS.join(", ")}.`,
        { code: "INVALID_INPUT" }
      );
    }
  }

  const settled = await Promise.allSettled(selected.map((name) => collectors[name]()));
  /** @type {Record<string, { available: boolean, data?: unknown, error?: string }>} */
  const output = {};

  selected.forEach((name, index) => {
    const result = settled[index];
    output[name] = result.status === "fulfilled"
      ? { available: true, data: result.value }
      : asErrorInfo(result.reason);
  });

  return {
    ...output,
    metadata: {
      mode,
      runtime: process.versions?.electron ? "electron" : "node",
      platform: process.platform,
      architecture: process.arch,
      collectedAt: new Date().toISOString()
    }
  };
}
