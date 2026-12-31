import { createServer } from "node:net";
import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";

import {
  redactSnapshot,
  getEnvironmentInfo,
  getTopProcesses,
  getTlsCertificate,
  measureTcpLatency,
  getProxyConfig,
  createGoSeekMonitor,
  BASIC_ADVANCED_NETWORK_SECTIONS
} from "../src/index.js";
import { createBrowserGoSeek } from "../src/adapters/browser.js";
import { detectEnvironmentFromSignals } from "../src/core/environment.js";
import {
  parsePsProcesses,
  enrichNetworkStatsWithRates,
  enrichDiskIOWithRates,
  resetRateSamples
} from "../src/core/native/helpers.js";
import { parseLinuxBatteryEntries, parseLinuxMounts } from "../src/core/native/linux.js";
import { parseMacOsPmsetBattery, parseMacOsDf } from "../src/core/native/macos.js";
import { parseWindowsBattery, parseWindowsProcesses } from "../src/core/native/windows.js";
import { setCollectorDepsForTesting } from "../src/core/collector.js";
import { setMonitorDepsForTesting } from "../src/monitoring/monitor.js";
import { normalizeTlsCertificate } from "../src/core/network/tls.js";
import {
  parseMacOsScutilProxy,
  parseWindowsProxySettings,
  detectVpnInterfaces
} from "../src/core/network/advanced.js";
import { runCli } from "../src/cli.js";

/** @param {number} [turns] */
async function flushMicrotasks(turns = 5) {
  for (let i = 0; i < turns; i++) await Promise.resolve();
}

describe("v1.2.0 — Battery & Power parsers", () => {
  it("parses Linux power_supply entries with battery and AC adapter", () => {
    const info = parseLinuxBatteryEntries([
      { name: "ACAD", type: "Mains", online: "1" },
      {
        name: "BAT0",
        type: "Battery",
        status: "Charging",
        capacity: "78",
        cycle_count: "142",
        energy_full: "45000000",
        energy_full_design: "50000000",
        energy_now: "35100000",
        voltage_now: "12300000",
        manufacturer: "SMP",
        model_name: "L19M4PF"
      }
    ]);
    assert.equal(info.hasBattery, true);
    assert.equal(info.isCharging, true);
    assert.equal(info.acConnected, true);
    assert.equal(info.percent, 78);
    assert.equal(info.cycleCount, 142);
    assert.equal(info.healthPercent, 90);
    assert.equal(info.batteries[0].voltage, 12.3);
  });

  it("returns hasBattery: false on Linux desktops with no battery", () => {
    const info = parseLinuxBatteryEntries([{ name: "AC", type: "Mains", online: "1" }]);
    assert.equal(info.hasBattery, false);
    assert.equal(info.acConnected, true);
    assert.deepEqual(info.batteries, []);
  });

  it("parses macOS pmset -g batt output", () => {
    const sample = "Now drawing from 'AC Power'\n -InternalBattery-0 (id=123)\t85%; charging; 0:45 remaining present: true";
    const info = parseMacOsPmsetBattery(sample);
    assert.equal(info.hasBattery, true);
    assert.equal(info.acConnected, true);
    assert.equal(info.isCharging, true);
    assert.equal(info.percent, 85);
  });

  it("parses Windows Win32_Battery output", () => {
    const info = parseWindowsBattery({
      Name: "BAT0",
      BatteryStatus: 6,
      EstimatedChargeRemaining: 62,
      DesignCapacity: 52000,
      FullChargeCapacity: 48000,
      DesignVoltage: 11400
    });
    assert.equal(info.hasBattery, true);
    assert.equal(info.isCharging, true);
    assert.equal(info.acConnected, true);
    assert.equal(info.percent, 62);
    assert.equal(info.healthPercent, 92.31);
    assert.equal(info.batteries[0].healthPercent, 92.31);
    assert.equal(info.batteries[0].voltage, 11.4);
  });
});

describe("v1.2.0 — Processes & top consumers", () => {
  afterEach(() => {
    setCollectorDepsForTesting();
  });

  it("parses POSIX ps lines and Windows Get-Process payloads", () => {
    const ps = [
      "  123     1  15.2   2.4 102400 Sl   alice  node",
      "  456     1   1.0   0.5  20480 S    root   sshd"
    ].join("\n");
    const parsed = parsePsProcesses(ps);
    assert.equal(parsed.length, 2);
    assert.deepEqual(parsed[0], {
      pid: 123,
      ppid: 1,
      cpuPercent: 15.2,
      memPercent: 2.4,
      memoryBytes: 102400 * 1024,
      state: "Sl",
      user: "alice",
      name: "node"
    });

    const win = parseWindowsProcesses([{ Id: 42, ProcessName: "Code", CPU: 12.3, WorkingSet64: 500000 }], 10_000_000);
    assert.deepEqual(win[0], {
      pid: 42,
      ppid: 0,
      cpuPercent: 12.3,
      memPercent: 5,
      memoryBytes: 500000,
      state: "running",
      user: "",
      name: "Code"
    });
    assert.equal(parseWindowsProcesses([{ Id: 42, ProcessName: "Code", WorkingSet64: 500000 }], 0)[0].memPercent, 0);
  });

  it("sorts and limits top processes and validates options", async () => {
    setCollectorDepsForTesting({
      native: /** @type {any} */ ({
        getProcesses: async () => [
          { pid: 1, ppid: 0, cpuPercent: 5, memPercent: 10, memoryBytes: 500, state: "S", user: "a", name: "low-cpu" },
          { pid: 2, ppid: 0, cpuPercent: 80, memPercent: 1, memoryBytes: 100, state: "R", user: "a", name: "high-cpu" },
          { pid: 3, ppid: 0, cpuPercent: 20, memPercent: 30, memoryBytes: 900, state: "S", user: "a", name: "high-mem" }
        ]
      })
    });

    const topCpu = await getTopProcesses({ sortBy: "cpu", limit: 2 });
    assert.deepEqual(topCpu.map((p) => p.name), ["high-cpu", "high-mem"]);

    const topMem = await getTopProcesses({ sortBy: "memory", limit: 1 });
    assert.deepEqual(topMem.map((p) => p.name), ["high-mem"]);

    await assert.rejects(() => getTopProcesses({ sortBy: /** @type {any} */ ("disk") }), { code: "INVALID_INPUT" });
    await assert.rejects(() => getTopProcesses({ limit: 0 }), { code: "INVALID_INPUT" });
  });
});

describe("v1.2.0 — Environment, container, WSL & VM detection", () => {
  it("detects Docker, Kubernetes, WSL2, hypervisors, and CI providers", () => {
    const docker = detectEnvironmentFromSignals({
      platform: "linux",
      hasDockerEnv: true,
      env: { GITHUB_ACTIONS: "true" }
    });
    assert.equal(docker.isContainer, true);
    assert.equal(docker.containerRuntime, "docker");
    assert.equal(docker.isCi, true);
    assert.equal(docker.ciProvider, "github-actions");

    const k8s = detectEnvironmentFromSignals({
      platform: "linux",
      env: { KUBERNETES_SERVICE_HOST: "10.0.0.1" }
    });
    assert.equal(k8s.containerRuntime, "kubernetes");

    const wsl = detectEnvironmentFromSignals({
      platform: "linux",
      release: "5.15.133.1-microsoft-standard-WSL2",
      dmiText: ""
    });
    assert.equal(wsl.isWsl, true);
    assert.equal(wsl.wslVersion, 2);
    assert.equal(wsl.isVm, true);

    const vm = detectEnvironmentFromSignals({
      platform: "linux",
      dmiText: "VMware, Inc. VMware Virtual Platform"
    });
    assert.equal(vm.isVm, true);
    assert.equal(vm.hypervisor, "vmware");

    const azure = detectEnvironmentFromSignals({
      platform: "linux",
      dmiText: "Microsoft Corporation Virtual Machine Azure"
    });
    assert.equal(azure.isVm, true);
    assert.equal(azure.hypervisor, "azure");

    const chromebook = detectEnvironmentFromSignals({
      platform: "linux",
      dmiText: "Google Eve Chromebook"
    });
    assert.equal(chromebook.isVm, false);
    assert.equal(chromebook.hypervisor, null);
  });

  it("collects live environment info cleanly", async () => {
    const env = await getEnvironmentInfo();
    assert.equal(env.platform, process.platform);
    assert.equal(env.arch, process.arch);
    assert.equal(typeof env.isContainer, "boolean");
    assert.equal(typeof env.isVm, "boolean");
  });
});

describe("v1.2.0 — Privacy redaction", () => {
  it("redacts sensitive fields without mutating input, supports deterministic hashing and circular refs", () => {
    /** @type {Record<string, any>} */
    const input = {
      hostname: "dev-laptop",
      serialNumber: "SN-12345",
      mac: "aa:bb:cc:dd:ee:ff",
      ip: "192.168.1.42",
      user: "alice",
      customSecret: "top-secret",
      cpu: "Core i7"
    };
    input.self = input;

    const masked = redactSnapshot(input, { fields: ["customSecret"] });
    assert.equal(input.hostname, "dev-laptop"); // original not mutated
    assert.equal(masked.hostname, "[REDACTED]");
    assert.equal(masked.serialNumber, "[REDACTED]");
    assert.equal(masked.mac, "[REDACTED]");
    assert.equal(masked.ip, "[REDACTED]");
    assert.equal(masked.user, "[REDACTED]");
    assert.equal(masked.customSecret, "[REDACTED]");
    assert.equal(masked.cpu, "Core i7");
    assert.equal(masked.self, "[Circular]");

    const hashed1 = redactSnapshot({ ip: "10.0.0.1" }, { hash: true });
    const hashed2 = redactSnapshot({ ip: "10.0.0.1" }, { hash: true });
    const hashed3 = redactSnapshot({ ip: "10.0.0.2" }, { hash: true });
    assert.match(hashed1.ip, /^\[REDACTED:[0-9a-f]{16}\]$/);
    assert.equal(hashed1.ip, hashed2.ip);
    assert.notEqual(hashed1.ip, hashed3.ip);

    const customHashed = redactSnapshot({ mac: "aa:bb:cc:dd:ee:ff" }, { replacement: "MASKED", hash: true });
    assert.match(customHashed.mac, /^MASKED:[0-9a-f]{16}$/);

    const pubIp = redactSnapshot({
      ipv4: { available: true, data: "203.0.113.10" },
      ipv6: { available: true, data: "2001:db8::1" }
    });
    assert.equal(pubIp.ipv4.data, "[REDACTED]");
    assert.equal(pubIp.ipv6.data, "[REDACTED]");

    const vpnRedacted = redactSnapshot({
      active: true,
      interfaces: [{ name: "tun0", addresses: ["10.8.0.2"], type: "openvpn/tun" }]
    });
    assert.deepEqual(vpnRedacted.interfaces[0].addresses, ["[REDACTED]"]);

    const dmiRedacted = redactSnapshot({
      motherboard: { available: true, data: { board_serial: "SN123", product_uuid: "UUID-999", board_asset_tag: "TAG" } },
      host: "secret.internal"
    });
    assert.equal(dmiRedacted.motherboard.data.board_serial, "[REDACTED]");
    assert.equal(dmiRedacted.motherboard.data.product_uuid, "[REDACTED]");
    assert.equal(dmiRedacted.motherboard.data.board_asset_tag, "[REDACTED]");
    assert.equal(dmiRedacted.host, "[REDACTED]");
  });

  it("supports redaction option on browser getSnapshot()", async () => {
    const client = createBrowserGoSeek();
    const snap = /** @type {any} */ (await client.getSnapshot({ redact: { fields: ["platform"] } }));
    if (snap.system.data.platform) {
      assert.equal(snap.system.data.platform, "[REDACTED]");
    }
  });
});

describe("v1.2.0 — TLS certificate normalization & validation", () => {
  it("normalizes valid and expired TLS peer certificates", () => {
    const now = Date.parse("2026-06-01T00:00:00Z");
    const valid = normalizeTlsCertificate(
      /** @type {any} */ ({
        subject: { CN: "example.com" },
        issuer: { CN: "Test CA" },
        subjectaltname: "DNS:example.com, DNS:www.example.com",
        valid_from: "2026-05-01T00:00:00Z",
        valid_to: "2026-06-11T00:00:00Z",
        fingerprint256: "AA:BB",
        serialNumber: "01"
      }),
      { host: "example.com", port: 443, authorized: true, protocol: "TLSv1.3", cipher: { name: "TLS_AES_256_GCM_SHA384" }, nowMs: now }
    );
    assert.equal(valid.expired, false);
    assert.equal(valid.daysRemaining, 10);
    assert.deepEqual(valid.subjectAltNames, ["DNS:example.com", "DNS:www.example.com"]);
    assert.equal(valid.protocol, "TLSv1.3");

    const expired = normalizeTlsCertificate(
      /** @type {any} */ ({ valid_to: "2026-05-20T00:00:00Z" }),
      { host: "old.example.com", port: 443, authorized: false, nowMs: now }
    );
    assert.equal(expired.expired, true);
    assert.ok((expired.daysRemaining ?? 0) < 0);
  });

  it("validates getTlsCertificate inputs and skips SNI for IP literals", async () => {
    await assert.rejects(() => getTlsCertificate({ host: "" }), { code: "INVALID_INPUT" });
    await assert.rejects(() => getTlsCertificate({ host: "example.com", port: 99999 }), { code: "INVALID_INPUT" });

    // Must attempt connection rather than throwing ERR_INVALID_ARG_VALUE for IP SNI
    await assert.rejects(
      () => getTlsCertificate({ host: "127.0.0.1", port: 1, timeout: 300 }),
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        assert.ok(!msg.includes("ServerName") && !msg.includes("IP address"), `unexpected SNI error: ${msg}`);
        return true;
      }
    );
  });
});

describe("v1.2.0 — Monitor threshold alerts", () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"] });
  });

  afterEach(() => {
    setMonitorDepsForTesting();
    mock.timers.reset();
    mock.restoreAll();
  });

  it("validates threshold options", () => {
    assert.throws(() => createGoSeekMonitor({ thresholds: { cpu: 0 } }), RangeError);
    assert.throws(() => createGoSeekMonitor({ alertCooldownMs: -1 }), RangeError);
  });

  it("emits alert events when thresholds are breached and honors cooldown", async () => {
    setMonitorDepsForTesting({
      collectMetrics: /** @type {any} */ (async () => ({
        cpu: { available: true, data: { currentLoad: 92 } },
        memory: { available: true, data: { total: 1000, used: 850 } },
        cpuTemperature: { available: true, data: { main: 88 } }
      }))
    });

    const monitor = createGoSeekMonitor({
      interval: 1000,
      thresholds: { cpu: 80, memory: 80, temperature: 80 },
      alertCooldownMs: 5000
    });
    const alerts = mock.fn();
    monitor.on("alert", alerts);
    monitor.start();

    await flushMicrotasks();
    assert.equal(alerts.mock.callCount(), 3);

    mock.timers.tick(1000);
    await flushMicrotasks();
    assert.equal(alerts.mock.callCount(), 3); // suppressed by cooldown

    mock.timers.tick(5000);
    await flushMicrotasks();
    assert.equal(alerts.mock.callCount(), 6); // fires again after cooldown

    monitor.dispose();
  });

  it("uses total - available for memory threshold alerts so reclaimable cache does not false-alert", async () => {
    setMonitorDepsForTesting({
      collectMetrics: /** @type {any} */ (async () => ({
        memory: { available: true, data: { total: 1000, used: 900, available: 600 } }
      }))
    });

    const monitor = createGoSeekMonitor({
      interval: 1000,
      thresholds: { memory: 80 }
    });
    const alerts = mock.fn();
    monitor.on("alert", alerts);
    monitor.start();

    await flushMicrotasks();
    assert.equal(alerts.mock.callCount(), 0); // effective usage is 40%, not 90%
    monitor.dispose();
  });
});

describe("v1.2.0 — Live throughput & disk IOPS rates", () => {
  beforeEach(() => {
    resetRateSamples();
  });

  it("computes rx_sec/tx_sec and rIO_sec/wIO_sec deltas between samples", () => {
    const firstNet = enrichNetworkStatsWithRates([{ iface: "eth0", rx_bytes: 1000, tx_bytes: 2000 }], 1000);
    assert.equal(firstNet[0].rx_sec, null);
    assert.equal(firstNet[0].tx_sec, null);

    const secondNet = enrichNetworkStatsWithRates([{ iface: "eth0", rx_bytes: 3000, tx_bytes: 5000 }], 3000);
    assert.equal(secondNet[0].rx_sec, 1000);
    assert.equal(secondNet[0].tx_sec, 1500);

    const firstDisk = enrichDiskIOWithRates({ rIO: 100, wIO: 50 }, 1000);
    assert.equal(firstDisk.rIO_sec, null);
    assert.equal(firstDisk.wIO_sec, null);

    const secondDisk = enrichDiskIOWithRates({ rIO: 200, wIO: 150 }, 3000);
    assert.equal(secondDisk.rIO_sec, 50);
    assert.equal(secondDisk.wIO_sec, 50);
  });
});

describe("v1.2.0 — TCP latency/jitter, proxy, VPN & multi-mount filesystems", () => {
  const savedProxyEnv = {
    HTTP_PROXY: process.env.HTTP_PROXY,
    HTTPS_PROXY: process.env.HTTPS_PROXY,
    ALL_PROXY: process.env.ALL_PROXY,
    NO_PROXY: process.env.NO_PROXY
  };

  afterEach(() => {
    for (const [key, val] of Object.entries(savedProxyEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  });

  it("measures TCP latency and jitter against a local ephemeral server", async () => {
    const server = createServer((socket) => socket.end());
    await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;

    try {
      const stats = await measureTcpLatency({ host: "127.0.0.1", port, count: 3, timeout: 1500, intervalMs: 0 });
      assert.equal(stats.count, 3);
      assert.equal(stats.succeeded, 3);
      assert.equal(stats.lossPercent, 0);
      assert.equal(typeof stats.minMs, "number");
      assert.equal(typeof stats.maxMs, "number");
      assert.equal(typeof stats.avgMs, "number");
      assert.equal(typeof stats.jitterMs, "number");
    } finally {
      await new Promise((resolve) => server.close(() => resolve(undefined)));
    }
  });

  it("parses macOS scutil proxy, Windows registry proxy, env proxy, and VPN interfaces", async () => {
    assert.ok(BASIC_ADVANCED_NETWORK_SECTIONS.includes("proxy"));
    assert.ok(BASIC_ADVANCED_NETWORK_SECTIONS.includes("vpn"));

    const scutil = parseMacOsScutilProxy("HTTPEnable : 1\nHTTPProxy : 127.0.0.1\nHTTPPort : 8080\n");
    assert.equal(scutil.enabled, true);
    assert.equal(scutil.httpProxy, "http://127.0.0.1:8080");

    const winProxy = parseWindowsProxySettings({ ProxyEnable: 1, ProxyServer: "proxy.corp:3128", ProxyOverride: "localhost" });
    assert.equal(winProxy.enabled, true);
    assert.equal(winProxy.httpProxy, "proxy.corp:3128");
    assert.equal(winProxy.noProxy, "localhost");

    const winMultiProxy = parseWindowsProxySettings({
      ProxyEnable: 1,
      ProxyServer: "http=127.0.0.1:8080;https=127.0.0.1:8443;socks=127.0.0.1:1080"
    });
    assert.equal(winMultiProxy.enabled, true);
    assert.equal(winMultiProxy.httpProxy, "127.0.0.1:8080");
    assert.equal(winMultiProxy.httpsProxy, "127.0.0.1:8443");
    assert.equal(winMultiProxy.socksProxy, "127.0.0.1:1080");

    process.env.HTTPS_PROXY = "http://proxy.example:8443";
    const envProxy = await getProxyConfig();
    assert.equal(envProxy.enabled, true);
    assert.equal(envProxy.httpsProxy, "http://proxy.example:8443");
    assert.equal(envProxy.source, "env");

    const vpn = detectVpnInterfaces({
      lo: [{ address: "127.0.0.1", netmask: "255.0.0.0", family: "IPv4", mac: "00:00:00:00:00:00", internal: true, cidr: "127.0.0.1/8" }],
      tun9: [{ address: "10.0.0.1", netmask: "255.0.0.0", family: "IPv4", mac: "00:00:00:00:00:00", internal: true, cidr: "10.0.0.1/8" }],
      utun0: [{ address: "fe80::1", netmask: "ffff:ffff:ffff:ffff::", family: "IPv6", mac: "00:00:00:00:00:00", internal: false, scopeid: 1, cidr: "fe80::1/64" }],
      utun3: [{ address: "100.64.0.1", netmask: "255.255.255.0", family: "IPv4", mac: "00:00:00:00:00:00", internal: false, cidr: "100.64.0.1/24" }],
      wg0: [{ address: "10.8.0.2", netmask: "255.255.255.0", family: "IPv4", mac: "00:00:00:00:00:00", internal: false, cidr: "10.8.0.2/24" }]
    });
    assert.equal(vpn.active, true);
    assert.deepEqual(vpn.interfaces.map((i) => i.name), ["utun3", "wg0"]);
    assert.equal(vpn.interfaces[1].type, "wireguard");
  });

  it("parses multi-mount filesystems on Linux and macOS", () => {
    const linuxMounts = parseLinuxMounts([
      "proc /proc proc rw,nosuid 0 0",
      "/dev/nvme0n1p2 / ext4 rw,relatime 0 0",
      "/dev/nvme0n1p1 /boot/efi vfat ro,relatime 0 0",
      "/dev/nvme0n1p2 / ext4 rw,relatime 0 0"
    ].join("\n"));
    assert.deepEqual(linuxMounts, [
      { fs: "/dev/nvme0n1p2", mount: "/", type: "ext4", rw: true },
      { fs: "/dev/nvme0n1p1", mount: "/boot/efi", type: "vfat", rw: false }
    ]);

    const macDf = parseMacOsDf([
      "Filesystem 1024-blocks Used Available Capacity Mounted on",
      "devfs 200 200 0 100% /dev",
      "/dev/disk3s1s1 488245288 10000000 400000000 3% /",
      "/dev/disk3s5 488245288 50000000 400000000 12% /System/Volumes/Data"
    ].join("\n"));
    assert.equal(macDf.length, 2);
    assert.equal(macDf[0].mount, "/");
    assert.equal(macDf[1].mount, "/System/Volumes/Data");
  });
});

describe("v1.2.0 — Zero-dependency CLI", () => {
  function createBuffers() {
    let out = "";
    let err = "";
    return {
      io: {
        stdout: { write: (/** @type {string} */ s) => { out += s; } },
        stderr: { write: (/** @type {string} */ s) => { err += s; } }
      },
      getOut: () => out,
      getErr: () => err
    };
  }

  it("handles --version, --help, env --json, and unknown commands", async () => {
    const v = createBuffers();
    assert.equal(await runCli(["--version"], v.io), 0);
    assert.equal(v.getOut().trim(), "1.2.0");

    const h = createBuffers();
    assert.equal(await runCli(["--help"], h.io), 0);
    assert.ok(h.getOut().includes("go-seek"));

    const e = createBuffers();
    assert.equal(await runCli(["env", "--json"], e.io), 0);
    const parsedEnv = JSON.parse(e.getOut());
    assert.equal(parsedEnv.platform, process.platform);

    const bad = createBuffers();
    assert.equal(await runCli(["not-a-command"], bad.io), 1);
    assert.ok(bad.getErr().includes("Unknown command"));

    const badMode = createBuffers();
    assert.equal(await runCli(["network", "--mode", "invalid"], badMode.io), 1);
    assert.ok(badMode.getErr().includes("mode"));

    const badSort = createBuffers();
    assert.equal(await runCli(["processes", "--sort", "invalid"], badSort.io), 1);
    assert.ok(badSort.getErr().includes("sortBy"));

    const badIpv6 = createBuffers();
    assert.equal(await runCli(["check", "2001:db8::1"], badIpv6.io), 1);
    assert.ok(badIpv6.getErr().includes("[ipv6]:port"));

    const redactedCheck = createBuffers();
    assert.equal(await runCli(["check", "127.0.0.1:1", "--timeout", "500", "--redact"], redactedCheck.io), 1);
    assert.equal(JSON.parse(redactedCheck.getOut()).host, "[REDACTED]");
  });
});
