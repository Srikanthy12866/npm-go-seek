import { createServer } from "node:net";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const dnsMock = vi.hoisted(() => ({
  lookup: vi.fn(),
  resolve4: vi.fn(),
  resolve6: vi.fn(),
  resolveMx: vi.fn(),
  resolveTxt: vi.fn(),
  resolveNs: vi.fn(),
  resolveCname: vi.fn(),
  resolveSoa: vi.fn(),
  resolveSrv: vi.fn(),
  reverse: vi.fn(),
  getServers: vi.fn(() => ["8.8.8.8", "1.1.1.1"])
}));

vi.mock("node:dns/promises", () => ({
  default: dnsMock
}));

import {
  createGoSeek,
  GoSeekError,
  DNS_RECORD_TYPES,
  BASIC_ADVANCED_NETWORK_SECTIONS,
  ALL_ADVANCED_NETWORK_SECTIONS,
  getBasicNetworkInfo,
  getIpAddresses,
  lookupDns,
  getDnsRecords,
  reverseDnsLookup,
  getDnsServers,
  checkTcpConnectivity,
  checkPortAccessibility,
  checkHttpConnectivity,
  checkHttpsConnectivity,
  getPublicIp,
  getPublicNetworkInfo,
  getAdvancedNetworkInfo
} from "../src/index.js";

import {
  hexToIpv4,
  parseProcNetRoute,
  parseLinuxDefaultRoute,
  parseMacOsRouteGet,
  parseResolvConf,
  parseNmcliWifi,
  parseMacOsIfconfigLinkSpeeds,
  parseWindowsNetshWifi,
  parseEndpoint,
  parseSsConnections,
  parseNetstatConnections
} from "../src/core/network/advanced.js";

import { logResult } from "./logHelper.js";

describe("Network Information — Sections 1 & 2 (Basic & IPv4/IPv6)", () => {
  it("returns basic system and network interface metadata", () => {
    const info = getBasicNetworkInfo();
    logResult("getBasicNetworkInfo", info);
    expect(typeof info.hostname).toBe("string");
    expect(info.os.platform).toBe(process.platform);
    expect(info.arch).toBe(process.arch);
    expect(Array.isArray(info.interfaces)).toBe(true);
    if (info.interfaces.length > 0) {
      const first = info.interfaces[0];
      expect(typeof first.name).toBe("string");
      expect(typeof first.mac).toBe("string");
      expect(Array.isArray(first.ipv4)).toBe(true);
      expect(Array.isArray(first.ipv6)).toBe(true);
    }
  });

  it("returns detailed IPv4 and IPv6 records and supports filtering & validation", () => {
    const all = getIpAddresses();
    logResult("getIpAddresses", all);
    expect(Array.isArray(all.ipv4)).toBe(true);
    expect(Array.isArray(all.ipv6)).toBe(true);
    expect(all.all.length).toBe(all.ipv4.length + all.ipv6.length);

    for (const entry of all.all) {
      expect(typeof entry.interface).toBe("string");
      expect(typeof entry.mac).toBe("string");
      expect(typeof entry.address).toBe("string");
      expect(["IPv4", "IPv6"]).toContain(entry.family);
      expect(typeof entry.netmask).toBe("string");
      expect(typeof entry.internal).toBe("boolean");
      expect(entry.scopeid === null || typeof entry.scopeid === "number").toBe(true);
    }

    const v4Only = getIpAddresses({ family: "IPv4" });
    expect(v4Only.ipv6).toEqual([]);

    const externalOnly = getIpAddresses({ includeInternal: false });
    expect(externalOnly.all.every((e) => !e.internal)).toBe(true);

    expect(() => getIpAddresses({ family: /** @type {any} */ ("IPv5") })).toThrow(GoSeekError);
    expect(() => getIpAddresses({ interfaceName: "   " })).toThrow(GoSeekError);
  });
});

describe("Network Information — Section 3 (DNS)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dnsMock.lookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 }
    ]);
    dnsMock.resolve4.mockResolvedValue(["93.184.216.34"]);
    dnsMock.resolve6.mockResolvedValue(["2606:2800:220:1:248:1893:25c8:1946"]);
    dnsMock.resolveMx.mockResolvedValue([{ exchange: "mail.example.com", priority: 10 }]);
    dnsMock.resolveTxt.mockResolvedValue([["v=spf1 -all"]]);
    dnsMock.resolveNs.mockResolvedValue(["a.iana-servers.net"]);
    dnsMock.resolveCname.mockRejectedValue(new Error("ENODATA"));
    dnsMock.resolveSoa.mockResolvedValue({ nsname: "ns.icann.org", serial: 2024010101 });
    dnsMock.resolveSrv.mockRejectedValue(new Error("ENODATA"));
    dnsMock.reverse.mockResolvedValue(["dns.google"]);
    dnsMock.getServers.mockReturnValue(["8.8.8.8", "1.1.1.1"]);
  });

  it("performs DNS lookup, full record resolution with failure isolation, reverse DNS, and DNS servers", async () => {
    expect(DNS_RECORD_TYPES).toEqual(["A", "AAAA", "MX", "TXT", "NS", "CNAME", "SOA", "SRV"]);

    const lookedUp = await lookupDns("example.com");
    logResult("lookupDns", lookedUp);
    expect(lookedUp.hostname).toBe("example.com");
    expect(lookedUp.addresses).toHaveLength(2);
    expect(lookedUp.addresses[0]).toEqual({ address: "93.184.216.34", family: "IPv4" });
    expect(lookedUp.addresses[1].family).toBe("IPv6");

    const records = await getDnsRecords("example.com");
    logResult("getDnsRecords", records);
    expect(records.records.A).toEqual({ available: true, data: ["93.184.216.34"] });
    expect(records.records.AAAA.available).toBe(true);
    expect(records.records.MX.available).toBe(true);
    expect(records.records.TXT.available).toBe(true);
    expect(records.records.NS.available).toBe(true);
    expect(records.records.SOA.available).toBe(true);
    expect(records.records.CNAME).toEqual({ available: false, error: "ENODATA" });
    expect(records.records.SRV).toEqual({ available: false, error: "ENODATA" });

    const reversed = await reverseDnsLookup("8.8.8.8");
    logResult("reverseDnsLookup", reversed);
    expect(reversed).toEqual({ ip: "8.8.8.8", family: "IPv4", hostnames: ["dns.google"] });

    const servers = getDnsServers();
    logResult("getDnsServers", servers);
    expect(servers).toEqual(["8.8.8.8", "1.1.1.1"]);
  });

  it("validates DNS inputs and rejects invalid hostnames, IPs, and record types", async () => {
    await expect(lookupDns("")).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(lookupDns("example.com", { family: /** @type {any} */ (5) })).rejects.toMatchObject({
      code: "INVALID_INPUT"
    });
    await expect(getDnsRecords("example.com", { types: ["BOGUS"] })).rejects.toMatchObject({
      code: "INVALID_INPUT"
    });
    await expect(getDnsRecords("example.com", { types: /** @type {any} */ ("A") })).rejects.toMatchObject({
      code: "INVALID_INPUT"
    });
    await expect(reverseDnsLookup("not-an-ip")).rejects.toMatchObject({
      code: "INVALID_INPUT"
    });
  });
});

describe("Network Information — Section 4 (Connectivity)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("verifies TCP connectivity and port accessibility against a local ephemeral TCP server", async () => {
    const server = createServer((socket) => socket.end());
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;

    try {
      const tcp = await checkTcpConnectivity({ host: "127.0.0.1", port, timeout: 2000 });
      logResult("checkTcpConnectivity", tcp);
      expect(tcp.connected).toBe(true);
      expect(tcp.status).toBe("reachable");
      expect(tcp.protocol).toBe("tcp");
      expect(typeof tcp.latencyMs).toBe("number");

      const portCheck = await checkPortAccessibility("127.0.0.1", port, { timeout: 2000 });
      logResult("checkPortAccessibility (open)", portCheck);
      expect(portCheck.accessible).toBe(true);
      expect(portCheck.status).toBe("reachable");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }

    const closed = await checkPortAccessibility("127.0.0.1", port, { timeout: 1500 });
    logResult("checkPortAccessibility (closed)", closed);
    expect(closed.accessible).toBe(false);
    expect(["unreachable", "timeout"]).toContain(closed.status);
  });

  it("checks HTTP and HTTPS connectivity, cancels response body, and validates inputs", async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, statusText: "OK", body: { cancel } })
    );

    const http = await checkHttpConnectivity({ url: "http://example.com", method: "GET", timeout: 2000 });
    logResult("checkHttpConnectivity", http);
    expect(http.connected).toBe(true);
    expect(http.protocol).toBe("http");
    expect(http.statusCode).toBe(200);
    expect(cancel).toHaveBeenCalledTimes(1);

    const https = await checkHttpsConnectivity({ url: "https://example.com", timeout: 2000 });
    logResult("checkHttpsConnectivity", https);
    expect(https.connected).toBe(true);
    expect(https.protocol).toBe("https");
    expect(https.status).toBe("reachable");

    await expect(checkHttpsConnectivity({ url: "http://example.com" })).rejects.toMatchObject({
      code: "INVALID_INPUT"
    });
    await expect(checkTcpConnectivity({ host: "127.0.0.1", port: 70000 })).rejects.toMatchObject({
      code: "INVALID_INPUT"
    });
    await expect(checkTcpConnectivity({ host: "127.0.0.1", port: 80, timeout: 10 })).rejects.toMatchObject({
      code: "INVALID_INPUT"
    });
  });

  it("reports timeout status when fetch aborts with TimeoutError", async () => {
    const err = new Error("timed out");
    err.name = "TimeoutError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(err));

    const res = await checkHttpConnectivity({ url: "https://example.com", timeout: 500 });
    expect(res.connected).toBe(false);
    expect(res.status).toBe("timeout");
  });
});

describe("Network Information — Section 5 (Public Network)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches public IPv4, IPv6, geolocation, ISP, ASN, and country", async () => {
    const fetchMock = vi.fn(async (url) => {
      const target = String(url);
      if (target.includes("api4.ipify.org")) {
        return { ok: true, status: 200, json: async () => ({ ip: "203.0.113.10" }) };
      }
      if (target.includes("api6.ipify.org")) {
        return { ok: true, status: 200, json: async () => ({ ip: "2001:db8::1" }) };
      }
      if (target.includes("ipwho.is")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            ip: "203.0.113.10",
            city: "Bengaluru",
            region: "Karnataka",
            country: "India",
            country_code: "IN",
            continent: "Asia",
            continent_code: "AS",
            latitude: 12.9716,
            longitude: 77.5946,
            timezone: { id: "Asia/Kolkata" },
            connection: { asn: 15169, org: "Example Org", isp: "Example ISP", domain: "example.net" }
          })
        };
      }
      throw new Error(`Unexpected URL: ${target}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const ipOnly = await getPublicIp({ family: "IPv4" });
    logResult("getPublicIp", ipOnly);
    expect(ipOnly.ipv4).toEqual({ available: true, data: "203.0.113.10" });
    expect(ipOnly.ipv6).toBeUndefined();

    const info = await getPublicNetworkInfo();
    logResult("getPublicNetworkInfo", info);
    expect(info.ipv4).toEqual({ available: true, data: "203.0.113.10" });
    expect(info.ipv6).toEqual({ available: true, data: "2001:db8::1" });
    expect(info.geolocation.available).toBe(true);
    expect(info.geolocation.data?.city).toBe("Bengaluru");
    expect(info.isp.data?.name).toBe("Example ISP");
    expect(info.asn.data?.number).toBe(15169);
    expect(info.country.data).toMatchObject({ name: "India", code: "IN" });
  });

  it("isolates IPv6 failures while still returning IPv4 and geo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        const target = String(url);
        if (target.includes("api4")) return { ok: true, status: 200, json: async () => ({ ip: "198.51.100.5" }) };
        if (target.includes("api6")) throw new Error("No IPv6 route");
        return { ok: true, status: 200, json: async () => ({ success: true, country: "US", country_code: "US" }) };
      })
    );

    const info = await getPublicNetworkInfo();
    expect(info.ipv4).toEqual({ available: true, data: "198.51.100.5" });
    expect(info.ipv6).toEqual({ available: false, error: "No IPv6 route" });
    expect(info.country.available).toBe(true);
    expect(info.isp.available).toBe(false);
  });

  it("preserves numeric ASN 0 instead of coercing to string", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        const target = String(url);
        if (target.includes("api4")) return { ok: true, status: 200, json: async () => ({ ip: "198.51.100.5" }) };
        if (target.includes("api6")) throw new Error("No IPv6 route");
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, connection: { asn: 0, isp: "" } })
        };
      })
    );

    const info = await getPublicNetworkInfo();
    expect(info.asn).toEqual({
      available: true,
      data: { number: 0, organization: null }
    });
    expect(info.isp.available).toBe(false);
  });
});

describe("Network Information — Sections 6, 7 & 8 (Advanced Parsers, Modes, Client)", () => {
  beforeEach(() => {
    dnsMock.getServers.mockReturnValue(["8.8.8.8", "1.1.1.1"]);
  });

  it("parses Linux, macOS, and Windows routes, DNS, Wi-Fi, and socket outputs", () => {
    expect(hexToIpv4("0101A8C0")).toBe("192.168.1.1");
    expect(hexToIpv4("00000000")).toBe("0.0.0.0");

    const procRoutes = parseProcNetRoute(
      "Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\neth0\t00000000\t0101A8C0\t0003\t0\t0\t100\t00000000"
    );
    expect(procRoutes[0]).toMatchObject({
      interface: "eth0",
      destination: "0.0.0.0",
      gateway: "192.168.1.1",
      metric: 100,
      isDefault: true
    });

    expect(parseLinuxDefaultRoute("default via 10.0.0.1 dev eth0 proto dhcp metric 100")).toEqual({
      gateway: "10.0.0.1",
      interface: "eth0",
      metric: 100
    });

    expect(parseMacOsRouteGet("   route to: default\n    gateway: 192.168.0.1\n  interface: en0")).toEqual({
      gateway: "192.168.0.1",
      interface: "en0",
      metric: null
    });

    expect(parseResolvConf("# comment\nnameserver 1.1.1.1\nnameserver 8.8.8.8\nsearch corp.local home.lan")).toEqual({
      servers: ["1.1.1.1", "8.8.8.8"],
      searchDomains: ["corp.local", "home.lan"]
    });

    expect(parseNmcliWifi("no:Guest:40:54 Mbit/s:wlan0\nyes:OfficeWiFi:82:866 Mbit/s:wlan0")).toEqual({
      connected: true,
      interface: "wlan0",
      ssid: "OfficeWiFi",
      signalStrength: 82,
      linkSpeedMbps: 866
    });

    expect(parseNmcliWifi("yes:My\\:Home\\:WiFi:75:130 Mbit/s:wlan0")).toEqual({
      connected: true,
      interface: "wlan0",
      ssid: "My:Home:WiFi",
      signalStrength: 75,
      linkSpeedMbps: 130
    });

    expect(parseNmcliWifi("yes:Office\\\\:82:866 Mbit/s:wlan0")).toEqual({
      connected: true,
      interface: "wlan0",
      ssid: "Office\\",
      signalStrength: 82,
      linkSpeedMbps: 866
    });

    const macIfconfig = [
      "en0: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500",
      "\tmedia: autoselect (1000baseT <full-duplex>)",
      "\tstatus: active",
      "en1: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500",
      "\tmedia: autoselect (none)",
      "\tstatus: inactive",
      "en2: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500",
      "\tmedia: autoselect (2.5Gbase-T <full-duplex>)",
      "\tstatus: active"
    ].join("\n");
    expect(parseMacOsIfconfigLinkSpeeds(macIfconfig)).toEqual([
      { interface: "en0", type: "ethernet", status: "up", linkSpeedMbps: 1000 },
      { interface: "en1", type: "ethernet", status: "down", linkSpeedMbps: null },
      { interface: "en2", type: "ethernet", status: "up", linkSpeedMbps: 2500 }
    ]);

    expect(
      parseWindowsNetshWifi(
        "Name                   : Wi-Fi\nState                  : connected\nSSID                   : Studio5G\nReceive rate (Mbps)    : 433.3\nSignal                 : 91%"
      )
    ).toEqual({
      connected: true,
      interface: "Wi-Fi",
      ssid: "Studio5G",
      signalStrength: 91,
      linkSpeedMbps: 433.3
    });

    expect(
      parseWindowsNetshWifi([
        "There are 2 interfaces on the system:",
        "Name                   : Wi-Fi 1",
        "State                  : disconnected",
        "Name                   : Wi-Fi 2",
        "State                  : connected",
        "SSID                   : ConnectedNet",
        "Receive rate (Mbps)    : 866.7",
        "Signal                 : 88%"
      ].join("\r\n"))
    ).toEqual({
      connected: true,
      interface: "Wi-Fi 2",
      ssid: "ConnectedNet",
      signalStrength: 88,
      linkSpeedMbps: 866.7
    });

    expect(parseEndpoint("[::1]:8080")).toEqual({ address: "::1", port: 8080 });
    expect(parseEndpoint("127.0.0.1:443")).toEqual({ address: "127.0.0.1", port: 443 });
    expect(parseEndpoint("127.0.0.1:")).toEqual({ address: "127.0.0.1", port: null });
    expect(parseEndpoint("[::1]:")).toEqual({ address: "::1", port: null });

    const ssEntries = parseSsConnections(
      "tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:*\ntcp ESTAB 0 0 10.0.0.5:51234 93.184.216.34:443"
    );
    expect(ssEntries).toHaveLength(2);
    expect(ssEntries[0]).toMatchObject({ protocol: "tcp", state: "LISTEN", localPort: 22 });
    expect(ssEntries[1]).toMatchObject({ protocol: "tcp", state: "ESTAB", remotePort: 443 });

    const macNetstat = parseNetstatConnections(
      "tcp4 0 0 127.0.0.1.3000 *.* LISTEN\ntcp4 0 0 192.168.1.5.54321 1.1.1.1.443 ESTABLISHED\ntcp4 0 0 127.0.0.1. *.* LISTEN"
    );
    expect(macNetstat).toHaveLength(3);
    expect(macNetstat[0]).toMatchObject({ protocol: "tcp4", state: "LISTEN", localPort: 3000 });
    expect(macNetstat[1]).toMatchObject({ protocol: "tcp4", state: "ESTABLISHED", remotePort: 443 });
    expect(macNetstat[2]).toMatchObject({ protocol: "tcp4", state: "LISTEN", localPort: null });
  });

  it("supports basic and advanced modes without requiring any user approval parameter", async () => {
    expect(BASIC_ADVANCED_NETWORK_SECTIONS).not.toContain("firewall");
    expect(ALL_ADVANCED_NETWORK_SECTIONS).toContain("firewall");

    const basic = await getAdvancedNetworkInfo({ mode: "basic", sections: ["dnsConfig"] });
    logResult("getAdvancedNetworkInfo (basic)", basic);
    expect(basic.dnsConfig?.available).toBe(true);
    expect(basic.firewall).toBeUndefined();
    expect(basic.metadata.mode).toBe("basic");

    const advanced = await getAdvancedNetworkInfo({ mode: "advanced", sections: ["dnsConfig", "firewall"] });
    logResult("getAdvancedNetworkInfo (advanced)", advanced);
    expect(advanced.dnsConfig?.available).toBe(true);
    expect(typeof advanced.firewall?.available).toBe("boolean");
    expect(advanced.metadata.mode).toBe("advanced");

    await expect(getAdvancedNetworkInfo({ mode: /** @type {any} */ ("root") })).rejects.toMatchObject({
      code: "INVALID_INPUT"
    });
    await expect(getAdvancedNetworkInfo({ sections: ["unknownSection"] })).rejects.toMatchObject({
      code: "INVALID_INPUT"
    });
    await expect(getAdvancedNetworkInfo({ sections: /** @type {any} */ ("gateway") })).rejects.toMatchObject({
      code: "INVALID_INPUT"
    });
  });

  it("exposes all network APIs on createGoSeek() client and rejects after dispose()", async () => {
    const client = createGoSeek();
    expect(client.getBasicNetworkInfo().arch).toBe(process.arch);
    expect(Array.isArray(client.getIpAddresses().all)).toBe(true);
    expect(Array.isArray(client.getDnsServers())).toBe(true);

    client.dispose();
    expect(() => client.getBasicNetworkInfo()).toThrow(/disposed/);
    expect(() => client.getIpAddresses()).toThrow(/disposed/);
    await expect(client.lookupDns("example.com")).rejects.toThrow(/disposed/);
    await expect(client.getAdvancedNetworkInfo()).rejects.toThrow(/disposed/);
  });
});
