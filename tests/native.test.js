import os from "node:os";
import { describe, it, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import {
  toArray,
  parseKeyValues,
  getCpuLoadFromOs,
  resetCpuLoadSample,
  getCpuSpeedFromOs,
  getMemoryFromOs,
  getNetworkInterfacesFromOs,
  getCpuFromOs,
  getSystemFromOs
} from "../src/core/native/helpers.js";
import { getNativeProvider } from "../src/core/native/index.js";
import { parseMacOsNetstatStats } from "../src/core/native/macos.js";
import { logResult } from "./logHelper.js";

describe("Native Node.js helpers", () => {
  afterEach(() => {
    mock.restoreAll();
    resetCpuLoadSample();
  });

  it("normalizes values with toArray", () => {
    assert.deepEqual(toArray(null), []);
    assert.deepEqual(toArray(undefined), []);
    assert.deepEqual(toArray({ a: 1 }), [{ a: 1 }]);
    assert.deepEqual(toArray([1, 2]), [1, 2]);
  });

  it("parses key=value text lines", () => {
    const text = 'NAME="Ubuntu"\nVERSION_ID=24.04\n# comment\nEMPTY=';
    const parsed = parseKeyValues(text);
    logResult("parseKeyValues", parsed);
    assert.deepEqual(parsed, {
      NAME: "Ubuntu",
      VERSION_ID: "24.04",
      EMPTY: ""
    });
  });

  it("returns basic OS, CPU, memory, and network data without subprocesses", () => {
    const sys = getSystemFromOs();
    logResult("getSystemFromOs", sys);
    assert.equal(sys.platform, process.platform);
    assert.equal(sys.arch, process.arch);
    assert.equal(typeof sys.hostname, "string");

    const cpu = getCpuFromOs();
    logResult("getCpuFromOs", cpu);
    assert.ok(cpu.cores > 0);

    const mem = getMemoryFromOs();
    logResult("getMemoryFromOs", mem);
    assert.ok(mem.total > 0);
    assert.ok(mem.free >= 0);
    assert.ok(mem.used >= 0);

    const nets = getNetworkInterfacesFromOs();
    logResult("getNetworkInterfacesFromOs", nets);
    assert.ok(Array.isArray(nets));
  });

  it("computes CPU load deltas and CPU speed readings", () => {
    resetCpuLoadSample();
    const first = getCpuLoadFromOs();
    assert.ok(first.currentLoad >= 0);
    assert.ok(first.currentLoad <= 100);
    assert.ok(first.cpus.length > 0);

    const second = getCpuLoadFromOs();
    logResult("getCpuLoadFromOs", second);
    assert.ok(second.currentLoad >= 0);
    assert.ok(second.currentLoad <= 100);

    const speed = getCpuSpeedFromOs();
    logResult("getCpuSpeedFromOs", speed);
    assert.ok(speed.avg >= 0);
    assert.ok(speed.cores.length > 0);
  });

  it("returns a complete platform native provider", () => {
    const provider = getNativeProvider();
    assert.equal(typeof provider.getSystemInfo, "function");
    assert.equal(typeof provider.getCpuInfo, "function");
    assert.equal(typeof provider.getMemoryInfo, "function");
    assert.equal(typeof provider.getMotherboardInfo, "function");
    assert.equal(typeof provider.getBiosInfo, "function");
    assert.equal(typeof provider.getGpuInfo, "function");
    assert.equal(typeof provider.getDiskInfo, "function");
    assert.equal(typeof provider.getNetworkInfo, "function");
    assert.equal(typeof provider.getUsbDevices, "function");
    assert.equal(typeof provider.getPciDevices, "function");
    assert.equal(typeof provider.getInstalledSoftware, "function");
    assert.equal(typeof provider.getBatteryInfo, "function");
    assert.equal(typeof provider.getProcesses, "function");
    assert.equal(typeof provider.getCpuTemperature, "function");
    assert.equal(typeof provider.getDiskIO, "function");
    assert.equal(typeof provider.getNetworkStats, "function");
  });

  it("returns a complete platform native provider for win32, darwin, and linux", () => {
    const originalPlatform = process.platform;
    const expectedMethods = [
      "getSystemInfo",
      "getCpuInfo",
      "getMemoryInfo",
      "getMotherboardInfo",
      "getBiosInfo",
      "getGpuInfo",
      "getDiskInfo",
      "getNetworkInfo",
      "getUsbDevices",
      "getPciDevices",
      "getInstalledSoftware",
      "getBatteryInfo",
      "getProcesses",
      "getCpuTemperature",
      "getDiskIO",
      "getNetworkStats"
    ];

    try {
      for (const platform of ["win32", "darwin", "linux"]) {
        Object.defineProperty(process, "platform", { value: platform, configurable: true });
        const provider = getNativeProvider();
        for (const method of expectedMethods) {
          assert.equal(typeof provider[method], "function", `${platform}.${method}`);
        }
      }
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
    }
  });

  it("clamps CPU load deltas to [0, 100] when virtualized counters skew", () => {
    const samples = [
      [{ model: "vCPU", speed: 2400, times: { user: 100, nice: 0, sys: 50, idle: 100, irq: 0 } }],
      // Negative idle delta (idle decreased while total increased) -> would exceed 100% without clamping
      [{ model: "vCPU", speed: 2400, times: { user: 150, nice: 0, sys: 100, idle: 50, irq: 0 } }],
      // Idle grew faster than total -> would go below 0% without clamping
      [{ model: "vCPU", speed: 2400, times: { user: 100, nice: 0, sys: 50, idle: 200, irq: 0 } }]
    ];
    let idx = 0;
    mock.method(os, "cpus", () => samples[idx++]);
    resetCpuLoadSample();

    getCpuLoadFromOs();

    const high = getCpuLoadFromOs();
    assert.equal(high.currentLoad, 100);
    assert.equal(high.cpus[0].load, 100);

    const low = getCpuLoadFromOs();
    assert.equal(low.currentLoad, 0);
    assert.equal(low.cpus[0].load, 0);
  });

  it("parses both 10-column and 11-column macOS netstat -ibn rows accurately", () => {
    const sample = [
      "Name  Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll",
      "lo0   16384 <Link#1>                         12345     0    6789012    12345     0    9876543     0",
      "en0   1500  <Link#4>      a4:83:e7:11:22:33  50000     0   40000000    30000     0   20000000     0",
      "en0   1500  192.168.1     192.168.1.10       50000     0   40000000    30000     0   20000000     0"
    ].join("\n");

    assert.deepEqual(parseMacOsNetstatStats(sample), [
      { iface: "lo0", rx_bytes: 6789012, tx_bytes: 9876543 },
      { iface: "en0", rx_bytes: 40000000, tx_bytes: 20000000 }
    ]);
  });
});
