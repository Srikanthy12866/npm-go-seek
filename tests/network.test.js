import dns from "node:dns/promises";
import { createServer } from "node:net";
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";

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

const originalFetch = globalThis.fetch;

describe("Network Information — Sections 1 & 2 (Basic & IPv4/IPv6)", () => {
  it("returns basic system and network interface metadata", () => {
    const info = getBasicNetworkInfo();
    logResult("getBasicNetworkInfo", info);
    assert.equal(typeof info.hostname, "string");
    assert.equal(info.os.platform, process.platform);
    assert.equal(info.arch, process.arch);
    assert.ok(Array.isArray(info.interfaces));
    if (info.interfaces.length > 0) {
      const first = info.interfaces[0];
      assert.equal(typeof first.name, "string");
      assert.equal(typeof first.mac, "string");
      assert.ok(Array.isArray(first.ipv4));
      assert.ok(Array.isArray(first.ipv6));
    }
  });

  it("returns detailed IPv4 and IPv6 records and supports filtering & validation", () => {
    const all = getIpAddresses();
    logResult("getIpAddresses", all);
    assert.ok(Array.isArray(all.ipv4));
    assert.ok(Array.isArray(all.ipv6));
    assert.equal(all.all.length, all.ipv4.length + all.ipv6.length);

    for (const entry of all.all) {
      assert.equal(typeof entry.interface, "string");
      assert.equal(typeof entry.mac, "string");
      assert.equal(typeof entry.address, "string");
      assert.ok(["IPv4", "IPv6"].includes(entry.family));
      assert.equal(typeof entry.netmask, "string");
      assert.equal(typeof entry.internal, "boolean");
      assert.ok(entry.scopeid === null || typeof entry.scopeid === "number");
    }

    const v4Only = getIpAddresses({ family: "IPv4" });
    assert.deepEqual(v4Only.ipv6, []);

    const externalOnly = getIpAddresses({ includeInternal: false });
    assert.ok(externalOnly.all.every((e) => !e.internal));

    assert.throws(() => getIpAddresses({ family: /** @type {any} */ ("IPv5") }), GoSeekError);
    assert.throws(() => getIpAddresses({ interfaceName: "   " }), GoSeekError);
  });
});

describe("Network Information — Section 3 (DNS)", () => {
  beforeEach(() => {
    mock.method(dns, "lookup", async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 }
    ]);
    mock.method(dns, "resolve4", async () => ["93.184.216.34"]);
    mock.method(dns, "resolve6", async () => ["2606:2800:220:1:248:1893:25c8:1946"]);
    mock.method(dns, "resolveMx", async () => [{ exchange: "mail.example.com", priority: 10 }]);
    mock.method(dns, "resolveTxt", async () => [["v=spf1 -all"]]);
    mock.method(dns, "resolveNs", async () => ["a.iana-servers.net"]);
    mock.method(dns, "resolveCname", async () => { throw new Error("ENODATA"); });
    mock.method(dns, "resolveSoa", async () => ({ nsname: "ns.icann.org", serial: 2024010101 }));
    mock.method(dns, "resolveSrv", async () => { throw new Error("ENODATA"); });
    mock.method(dns, "reverse", async () => ["dns.google"]);
    mock.method(dns, "getServers", () => ["8.8.8.8", "1.1.1.1"]);
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it("performs DNS lookup, full record resolution with failure isolation, reverse DNS, and DNS servers", async () => {
    assert.deepEqual(DNS_RECORD_TYPES, ["A", "AAAA", "MX", "TXT", "NS", "CNAME", "SOA", "SRV"]);

    const lookedUp = await lookupDns("example.com");
    logResult("lookupDns", lookedUp);
    assert.equal(lookedUp.hostname, "example.com");
    assert.equal(lookedUp.addresses.length, 2);
    assert.deepEqual(lookedUp.addresses[0], { address: "93.184.216.34", family: "IPv4" });
    assert.equal(lookedUp.addresses[1].family, "IPv6");

    const records = await getDnsRecords("example.com");
    logResult("getDnsRecords", records);
    assert.deepEqual(records.records.A, { available: true, data: ["93.184.216.34"] });
    assert.equal(records.records.AAAA.available, true);
    assert.equal(records.records.MX.available, true);
    assert.equal(records.records.TXT.available, true);
    assert.equal(records.records.NS.available, true);
    assert.equal(records.records.SOA.available, true);
    assert.deepEqual(records.records.CNAME, { available: false, error: "ENODATA" });
    assert.deepEqual(records.records.SRV, { available: false, error: "ENODATA" });

    const reversed = await reverseDnsLookup("8.8.8.8");
    logResult("reverseDnsLookup", reversed);
    assert.deepEqual(reversed, { ip: "8.8.8.8", family: "IPv4", hostnames: ["dns.google"] });

    const servers = getDnsServers();
    logResult("getDnsServers", servers);
    assert.deepEqual(servers, ["8.8.8.8", "1.1.1.1"]);
  });

  it("validates DNS inputs and rejects invalid hostnames, IPs, and record types", async () => {
    await assert.rejects(() => lookupDns(""), { code: "INVALID_INPUT" });
    await assert.rejects(
      () => lookupDns("example.com", { family: /** @type {any} */ (5) }),
      { code: "INVALID_INPUT" }
    );
    await assert.rejects(
      () => getDnsRecords("example.com", { types: ["BOGUS"] }),
      { code: "INVALID_INPUT" }
    );
    await assert.rejects(
      () => getDnsRecords("example.com", { types: /** @type {any} */ ("A") }),
      { code: "INVALID_INPUT" }
    );
    await assert.rejects(() => reverseDnsLookup("not-an-ip"), { code: "INVALID_INPUT" });
  });
});

describe("Network Information — Section 4 (Connectivity)", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("verifies TCP connectivity and port accessibility against a local ephemeral TCP server", async () => {
    const server = createServer((socket) => socket.end());
    await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;

    try {
      const tcp = await checkTcpConnectivity({ host: "127.0.0.1", port, timeout: 2000 });
      logResult("checkTcpConnectivity", tcp);
      assert.equal(tcp.connected, true);
      assert.equal(tcp.status, "reachable");
      assert.equal(tcp.protocol, "tcp");
      assert.equal(typeof tcp.latencyMs, "number");

      const portCheck = await checkPortAccessibility("127.0.0.1", port, { timeout: 2000 });
      logResult("checkPortAccessibility (open)", portCheck);
      assert.equal(portCheck.accessible, true);
      assert.equal(portCheck.status, "reachable");
    } finally {
      await new Promise((resolve) => server.close(() => resolve(undefined)));
    }

    const closed = await checkPortAccessibility("127.0.0.1", port, { timeout: 1500 });
    logResult("checkPortAccessibility (closed)", closed);
    assert.equal(closed.accessible, false);
    assert.ok(["unreachable", "timeout"].includes(closed.status));
  });

  it("checks HTTP and HTTPS connectivity, cancels response body, and validates inputs", async () => {
    const cancel = mock.fn(async () => undefined);
    globalThis.fetch = /** @type {any} */ (
      mock.fn(async () => ({ ok: true, status: 200, statusText: "OK", body: { cancel } }))
    );

    const http = await checkHttpConnectivity({ url: "http://example.com", method: "GET", timeout: 2000 });
    logResult("checkHttpConnectivity", http);
    assert.equal(http.connected, true);
    assert.equal(http.protocol, "http");
    assert.equal(http.statusCode, 200);
    assert.equal(cancel.mock.callCount(), 1);

    const https = await checkHttpsConnectivity({ url: "https://example.com", timeout: 2000 });
    logResult("checkHttpsConnectivity", https);
    assert.equal(https.connected, true);
    assert.equal(https.protocol, "https");
    assert.equal(https.status, "reachable");

    await assert.rejects(() => checkHttpsConnectivity({ url: "http://example.com" }), {
      code: "INVALID_INPUT"
    });
    await assert.rejects(() => checkTcpConnectivity({ host: "127.0.0.1", port: 70000 }), {
      code: "INVALID_INPUT"
    });
    await assert.rejects(() => checkTcpConnectivity({ host: "127.0.0.1", port: 80, timeout: 10 }), {
      code: "INVALID_INPUT"
    });
  });

  it("reports timeout status when fetch aborts with TimeoutError", async () => {
    const err = new Error("timed out");
    err.name = "TimeoutError";
    globalThis.fetch = /** @type {any} */ (mock.fn(async () => { throw err; }));

    const res = await checkHttpConnectivity({ url: "https://example.com", timeout: 500 });
    assert.equal(res.connected, false);
    assert.equal(res.status, "timeout");
  });
});

describe("Network Information — Section 5 (Public Network)", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("fetches public IPv4, IPv6, geolocation, ISP, ASN, and country", async () => {
    globalThis.fetch = /** @type {any} */ (
      mock.fn(async (url) => {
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
      })
    );

    const ipOnly = await getPublicIp({ family: "IPv4" });
    logResult("getPublicIp", ipOnly);
    assert.deepEqual(ipOnly.ipv4, { available: true, data: "203.0.113.10" });
    assert.equal(ipOnly.ipv6, undefined);

    const info = await getPublicNetworkInfo();
    logResult("getPublicNetworkInfo", info);
    assert.deepEqual(info.ipv4, { available: true, data: "203.0.113.10" });
    assert.deepEqual(info.ipv6, { available: true, data: "2001:db8::1" });
    assert.equal(info.geolocation.available, true);
    assert.equal(info.geolocation.data?.city, "Bengaluru");
    assert.equal(info.isp.data?.name, "Example ISP");
    assert.equal(info.asn.data?.number, 15169);
    assert.equal(info.country.data?.name, "India");
    assert.equal(info.country.data?.code, "IN");
  });

  it("isolates IPv6 failures while still returning IPv4 and geo", async () => {
    globalThis.fetch = /** @type {any} */ (
      mock.fn(async (url) => {
        const target = String(url);
        if (target.includes("api4")) return { ok: true, status: 200, json: async () => ({ ip: "198.51.100.5" }) };
        if (target.includes("api6")) throw new Error("No IPv6 route");
        return { ok: true, status: 200, json: async () => ({ success: true, country: "US", country_code: "US" }) };
      })
    );

    const info = await getPublicNetworkInfo();
    assert.deepEqual(info.ipv4, { available: true, data: "198.51.100.5" });
    assert.deepEqual(info.ipv6, { available: false, error: "No IPv6 route" });
    assert.equal(info.country.available, true);
    assert.equal(info.isp.available, false);
  });

  it("preserves numeric ASN 0 instead of coercing to string", async () => {
    globalThis.fetch = /** @type {any} */ (
      mock.fn(async (url) => {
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
    assert.deepEqual(info.asn, {
      available: true,
      data: { number: 0, organization: null }
    });
    assert.equal(info.isp.available, false);
  });
});

describe("Network Information — Sections 6, 7 & 8 (Advanced Parsers, Modes, Client)", () => {
  beforeEach(() => {
    mock.method(dns, "getServers", () => ["8.8.8.8", "1.1.1.1"]);
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it("parses Linux, macOS, and Windows routes, DNS, Wi-Fi, and socket outputs", () => {
    assert.equal(hexToIpv4("0101A8C0"), "192.168.1.1");
    assert.equal(hexToIpv4("00000000"), "0.0.0.0");

    const procRoutes = parseProcNetRoute(
      "Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\neth0\t00000000\t0101A8C0\t0003\t0\t0\t100\t00000000"
    );
    assert.equal(procRoutes[0].interface, "eth0");
    assert.equal(procRoutes[0].destination, "0.0.0.0");
    assert.equal(procRoutes[0].gateway, "192.168.1.1");
    assert.equal(procRoutes[0].metric, 100);
    assert.equal(procRoutes[0].isDefault, true);

    assert.deepEqual(parseLinuxDefaultRoute("default via 10.0.0.1 dev eth0 proto dhcp metric 100"), {
      gateway: "10.0.0.1",
      interface: "eth0",
      metric: 100
    });

    assert.deepEqual(parseMacOsRouteGet("   route to: default\n    gateway: 192.168.0.1\n  interface: en0"), {
      gateway: "192.168.0.1",
      interface: "en0",
      metric: null
    });

    assert.deepEqual(parseResolvConf("# comment\nnameserver 1.1.1.1\nnameserver 8.8.8.8\nsearch corp.local home.lan"), {
      servers: ["1.1.1.1", "8.8.8.8"],
      searchDomains: ["corp.local", "home.lan"]
    });

    assert.deepEqual(parseNmcliWifi("no:Guest:40:54 Mbit/s:wlan0\nyes:OfficeWiFi:82:866 Mbit/s:wlan0"), {
      connected: true,
      interface: "wlan0",
      ssid: "OfficeWiFi",
      signalStrength: 82,
      linkSpeedMbps: 866
    });

    assert.deepEqual(parseNmcliWifi("yes:My\\:Home\\:WiFi:75:130 Mbit/s:wlan0"), {
      connected: true,
      interface: "wlan0",
      ssid: "My:Home:WiFi",
      signalStrength: 75,
      linkSpeedMbps: 130
    });

    assert.deepEqual(parseNmcliWifi("yes:Office\\\\:82:866 Mbit/s:wlan0"), {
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
    assert.deepEqual(parseMacOsIfconfigLinkSpeeds(macIfconfig), [
      { interface: "en0", type: "ethernet", status: "up", linkSpeedMbps: 1000 },
      { interface: "en1", type: "ethernet", status: "down", linkSpeedMbps: null },
      { interface: "en2", type: "ethernet", status: "up", linkSpeedMbps: 2500 }
    ]);

    assert.deepEqual(
      parseWindowsNetshWifi(
        "Name                   : Wi-Fi\nState                  : connected\nSSID                   : Studio5G\nReceive rate (Mbps)    : 433.3\nSignal                 : 91%"
      ),
      {
        connected: true,
        interface: "Wi-Fi",
        ssid: "Studio5G",
        signalStrength: 91,
        linkSpeedMbps: 433.3
      }
    );

    assert.deepEqual(
      parseWindowsNetshWifi([
        "There are 2 interfaces on the system:",
        "Name                   : Wi-Fi 1",
        "State                  : disconnected",
        "Name                   : Wi-Fi 2",
        "State                  : connected",
        "SSID                   : ConnectedNet",
        "Receive rate (Mbps)    : 866.7",
        "Signal                 : 88%"
      ].join("\r\n")),
      {
        connected: true,
        interface: "Wi-Fi 2",
        ssid: "ConnectedNet",
        signalStrength: 88,
        linkSpeedMbps: 866.7
      }
    );

    assert.deepEqual(parseEndpoint("[::1]:8080"), { address: "::1", port: 8080 });
    assert.deepEqual(parseEndpoint("127.0.0.1:443"), { address: "127.0.0.1", port: 443 });
    assert.deepEqual(parseEndpoint("127.0.0.1:"), { address: "127.0.0.1", port: null });
    assert.deepEqual(parseEndpoint("[::1]:"), { address: "::1", port: null });

    const ssEntries = parseSsConnections(
      "tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:*\ntcp ESTAB 0 0 10.0.0.5:51234 93.184.216.34:443"
    );
    assert.equal(ssEntries.length, 2);
    assert.equal(ssEntries[0].protocol, "tcp");
    assert.equal(ssEntries[0].state, "LISTEN");
    assert.equal(ssEntries[0].localPort, 22);
    assert.equal(ssEntries[1].protocol, "tcp");
    assert.equal(ssEntries[1].state, "ESTAB");
    assert.equal(ssEntries[1].remotePort, 443);

    const macNetstat = parseNetstatConnections(
      "tcp4 0 0 127.0.0.1.3000 *.* LISTEN\ntcp4 0 0 192.168.1.5.54321 1.1.1.1.443 ESTABLISHED\ntcp4 0 0 127.0.0.1. *.* LISTEN"
    );
    assert.equal(macNetstat.length, 3);
    assert.equal(macNetstat[0].protocol, "tcp4");
    assert.equal(macNetstat[0].state, "LISTEN");
    assert.equal(macNetstat[0].localPort, 3000);
    assert.equal(macNetstat[1].protocol, "tcp4");
    assert.equal(macNetstat[1].state, "ESTABLISHED");
    assert.equal(macNetstat[1].remotePort, 443);
    assert.equal(macNetstat[2].protocol, "tcp4");
    assert.equal(macNetstat[2].state, "LISTEN");
    assert.equal(macNetstat[2].localPort, null);
  });

  it("supports basic and advanced modes without requiring any user approval parameter", async () => {
    assert.ok(!BASIC_ADVANCED_NETWORK_SECTIONS.includes("firewall"));
    assert.ok(ALL_ADVANCED_NETWORK_SECTIONS.includes("firewall"));

    const basic = await getAdvancedNetworkInfo({ mode: "basic", sections: ["dnsConfig"] });
    logResult("getAdvancedNetworkInfo (basic)", basic);
    assert.equal(basic.dnsConfig?.available, true);
    assert.equal(basic.firewall, undefined);
    assert.equal(basic.metadata.mode, "basic");

    const advanced = await getAdvancedNetworkInfo({ mode: "advanced", sections: ["dnsConfig", "firewall"] });
    logResult("getAdvancedNetworkInfo (advanced)", advanced);
    assert.equal(advanced.dnsConfig?.available, true);
    assert.equal(typeof advanced.firewall?.available, "boolean");
    assert.equal(advanced.metadata.mode, "advanced");

    await assert.rejects(
      () => getAdvancedNetworkInfo({ mode: /** @type {any} */ ("root") }),
      { code: "INVALID_INPUT" }
    );
    await assert.rejects(
      () => getAdvancedNetworkInfo({ sections: ["unknownSection"] }),
      { code: "INVALID_INPUT" }
    );
    await assert.rejects(
      () => getAdvancedNetworkInfo({ sections: /** @type {any} */ ("gateway") }),
      { code: "INVALID_INPUT" }
    );
  });

  it("exposes all network APIs on createGoSeek() client and rejects after dispose()", async () => {
    const client = createGoSeek();
    assert.equal(client.getBasicNetworkInfo().arch, process.arch);
    assert.ok(Array.isArray(client.getIpAddresses().all));
    assert.ok(Array.isArray(client.getDnsServers()));

    client.dispose();
    assert.throws(() => client.getBasicNetworkInfo(), /disposed/);
    assert.throws(() => client.getIpAddresses(), /disposed/);
    await assert.rejects(() => client.lookupDns("example.com"), /disposed/);
    await assert.rejects(() => client.getAdvancedNetworkInfo(), /disposed/);
  });
});
