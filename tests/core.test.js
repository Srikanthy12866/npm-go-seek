import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";

import { createGoSeek, GoSeek, GoSeekError, createGoSeekError, isGoSeekError } from "../src/index.js";
import { setGoSeekDepsForTesting } from "../src/core/GoSeek.js";
import { logResult } from "./logHelper.js";
import { asErrorInfo } from "../src/core/errors.js";
import { detectRuntime } from "../src/core/runtime.js";
import {
  AVAILABLE_SECTIONS,
  OPTIONAL_SECTIONS,
  parseDpkgStatus,
  collectSection,
  collectSnapshot,
  collectMetrics,
  setCollectorDepsForTesting
} from "../src/core/collector.js";

describe("Go-Seek public API", () => {
  /** @type {Record<string, ReturnType<typeof mock.fn>>} */
  let nativeMock;
  /** @type {ReturnType<typeof mock.fn>} */
  let collectElevatedMock;

  beforeEach(() => {
    nativeMock = {
      getSystemInfo: mock.fn(async () => ({ platform: "linux", distro: "Ubuntu" })),
      getCpuInfo: mock.fn(async () => ({ brand: "Test CPU", cores: 8 })),
      getMemoryInfo: mock.fn(async () => ({ total: 16_000, free: 8_000 })),
      getMotherboardInfo: mock.fn(async () => ({ manufacturer: "TestBoard" })),
      getBiosInfo: mock.fn(async () => ({ vendor: "TestBIOS", version: "1.0" })),
      getGpuInfo: mock.fn(async () => ({ controllers: [], displays: [] })),
      getDiskInfo: mock.fn(async () => ({
        layout: [{ device: "/dev/sda" }],
        filesystems: [{ fs: "/dev/sda1", mount: "/" }]
      })),
      getNetworkInfo: mock.fn(async () => [{ iface: "eth0" }]),
      getUsbDevices: mock.fn(async () => [{ name: "Keyboard" }]),
      getPciDevices: mock.fn(async () => [{ type: "VGA" }]),
      getInstalledSoftware: mock.fn(async () => [{ name: "node", version: "24.0.0" }]),
      getBatteryInfo: mock.fn(async () => ({ hasBattery: false, isCharging: false, acConnected: true, percent: null, status: "no-battery", cycleCount: null, healthPercent: null, batteries: [] })),
      getProcesses: mock.fn(async () => [
        { pid: 100, ppid: 1, cpuPercent: 12.5, memPercent: 1.5, memoryBytes: 50_000, state: "S", user: "alice", name: "node" }
      ]),
      getCpuTemperature: mock.fn(async () => ({ main: 45 })),
      getDiskIO: mock.fn(async () => ({ rIO: 100, wIO: 50 })),
      getNetworkStats: mock.fn(async () => [{ iface: "eth0", rx_bytes: 10 }])
    };

    collectElevatedMock = mock.fn(async () => ({}));

    setCollectorDepsForTesting({
      native: /** @type {any} */ (nativeMock),
      getCpuLoadFromOs: () => ({ avgLoad: 0.5, currentLoad: 12.5, cpus: [{ load: 12.5 }] }),
      getCpuSpeedFromOs: () => ({ min: 3.0, max: 3.4, avg: 3.2, cores: [3.2] })
    });
    setGoSeekDepsForTesting({
      collectElevatedSnapshot: /** @type {any} */ (collectElevatedMock)
    });
  });

  afterEach(() => {
    setCollectorDepsForTesting();
    setGoSeekDepsForTesting();
    mock.restoreAll();
  });

  it("creates a function-based GoSeek client via createGoSeek() and GoSeek()", () => {
    const client = createGoSeek();
    const aliasClient = GoSeek();
    assert.equal(typeof client.getSnapshot, "function");
    assert.equal(typeof client.dispose, "function");
    assert.equal(typeof aliasClient.getSnapshot, "function");
    client.dispose();
    aliasClient.dispose();
  });

  it("exposes capabilities with zero-dependency note", async () => {
    const client = createGoSeek();
    const capabilities = await client.getCapabilities();
    logResult("getCapabilities", capabilities);
    assert.equal(capabilities.runtime, "node");
    assert.ok(capabilities.sections.includes("cpu"));
    assert.deepEqual(capabilities.optionalSections, ["software", "battery", "environment", "processes"]);
    assert.deepEqual(capabilities.metrics, [
      "cpu",
      "memory",
      "cpuFrequency",
      "cpuTemperature",
      "diskIO",
      "network"
    ]);
    client.dispose();
  });

  it("collects every individual section via GoSeek methods", async () => {
    const client = createGoSeek();
    const sections = {
      system: await client.getSystemInfo(),
      cpu: await client.getCpuInfo(),
      memory: await client.getMemoryInfo(),
      motherboard: await client.getMotherboardInfo(),
      bios: await client.getBiosInfo(),
      gpu: await client.getGpuInfo(),
      disks: await client.getDiskInfo(),
      network: await client.getNetworkInfo(),
      usb: await client.getUsbDevices(),
      pci: await client.getPciDevices(),
      software: await client.getInstalledSoftware(),
      battery: await client.getBatteryInfo(),
      processes: await client.getProcesses(),
      topProcesses: await client.getTopProcesses({ sortBy: "cpu", limit: 1 })
    };
    logResult("individualSections", sections);
    assert.deepEqual(sections.system, { platform: "linux", distro: "Ubuntu" });
    assert.deepEqual(sections.cpu, { brand: "Test CPU", cores: 8 });
    assert.deepEqual(sections.memory, { total: 16_000, free: 8_000 });
    assert.deepEqual(sections.motherboard, { manufacturer: "TestBoard" });
    assert.deepEqual(sections.bios, { vendor: "TestBIOS", version: "1.0" });
    assert.deepEqual(sections.gpu, { controllers: [], displays: [] });
    assert.deepEqual(sections.disks, {
      layout: [{ device: "/dev/sda" }],
      filesystems: [{ fs: "/dev/sda1", mount: "/" }]
    });
    assert.deepEqual(sections.network, [{ iface: "eth0" }]);
    assert.deepEqual(sections.usb, [{ name: "Keyboard" }]);
    assert.deepEqual(sections.pci, [{ type: "VGA" }]);
    assert.deepEqual(sections.software, [{ name: "node", version: "24.0.0" }]);
    assert.equal(sections.battery.hasBattery, false);
    assert.equal(sections.processes.length, 1);
    assert.equal(sections.topProcesses.length, 1);
    client.dispose();
  });

  it("rejects all methods after dispose and dispose is idempotent", async () => {
    const client = createGoSeek();
    client.dispose();
    client.dispose();

    const methods = [
      () => client.getSystemInfo(),
      () => client.getCpuInfo(),
      () => client.getMemoryInfo(),
      () => client.getMotherboardInfo(),
      () => client.getBiosInfo(),
      () => client.getGpuInfo(),
      () => client.getDiskInfo(),
      () => client.getNetworkInfo(),
      () => client.getUsbDevices(),
      () => client.getPciDevices(),
      () => client.getInstalledSoftware(),
      () => client.getSnapshot(),
      () => client.getElevatedSnapshot(),
      () => client.getMetrics(),
      () => client.getCapabilities()
    ];

    for (const invoke of methods) {
      await assert.rejects(invoke, /disposed/);
    }
    assert.throws(() => client.startMonitoring(), /disposed/);
  });

  it("caches getElevatedSnapshot results by section set and supports forceRefresh / clearElevatedCache", async () => {
    const results = [
      { bios: { available: true, data: { v: 1 } }, metadata: { elevated: true } },
      { bios: { available: true, data: { v: 2 } }, metadata: { elevated: true } },
      { motherboard: { available: true, data: { m: 1 } }, metadata: { elevated: true } },
      { bios: { available: true, data: { v: 3 } }, metadata: { elevated: true } }
    ];
    let idx = 0;
    collectElevatedMock = mock.fn(async () => results[idx++]);
    setGoSeekDepsForTesting({
      collectElevatedSnapshot: /** @type {any} */ (collectElevatedMock)
    });

    const client = createGoSeek();

    const first = await client.getElevatedSnapshot({ sections: ["bios", "bios"] });
    const cached = await client.getElevatedSnapshot({ sections: ["bios"] });
    assert.deepEqual(first, cached);
    assert.equal(collectElevatedMock.mock.callCount(), 1);

    const refreshed = await client.getElevatedSnapshot({ sections: ["bios"], forceRefresh: true });
    assert.deepEqual(refreshed.bios.data, { v: 2 });
    assert.equal(collectElevatedMock.mock.callCount(), 2);

    const otherSection = await client.getElevatedSnapshot({ sections: ["motherboard"] });
    assert.deepEqual(otherSection.motherboard.data, { m: 1 });
    assert.equal(collectElevatedMock.mock.callCount(), 3);

    client.clearElevatedCache();
    const afterClear = await client.getElevatedSnapshot({ sections: ["bios"], cache: false });
    assert.deepEqual(afterClear.bios.data, { v: 3 });
    assert.equal(collectElevatedMock.mock.callCount(), 4);

    client.dispose();
  });

  it("rejects unknown section in collectSection and keeps optional sections opt-in", async () => {
    assert.equal(AVAILABLE_SECTIONS.length, 10);
    assert.deepEqual(OPTIONAL_SECTIONS, ["software", "battery", "environment", "processes"]);
    assert.ok(!AVAILABLE_SECTIONS.includes("software"));
    await assert.rejects(() => collectSection("unknown"), TypeError);
  });

  it("parses Debian/Ubuntu dpkg status entries", () => {
    const sample = [
      "Package: curl",
      "Status: install ok installed",
      "Architecture: amd64",
      "Version: 8.5.0-2ubuntu10",
      "",
      "Package: removed-pkg",
      "Status: deinstall ok config-files",
      "Architecture: amd64",
      "Version: 1.0.0"
    ].join("\n");

    const parsed = parseDpkgStatus(sample);
    logResult("parseDpkgStatus", parsed);
    assert.deepEqual(parsed, [
      { name: "curl", version: "8.5.0-2ubuntu10", arch: "amd64" }
    ]);
  });

  it("deduplicates sections and isolates failures in collectSnapshot", async () => {
    nativeMock.getBiosInfo = mock.fn(async () => {
      throw new Error("BIOS blocked");
    });

    const snapshot = await collectSnapshot({
      sections: ["cpu", "cpu", "bios", "nonexistent"]
    });
    logResult("collectSnapshot", snapshot);

    assert.equal(nativeMock.getCpuInfo.mock.callCount(), 1);
    assert.deepEqual(snapshot.cpu, { available: true, data: { brand: "Test CPU", cores: 8 } });
    assert.deepEqual(snapshot.bios, { available: false, error: "BIOS blocked" });
    assert.equal(snapshot.nonexistent.available, false);
    assert.equal(snapshot.metadata.runtime, "node");
    assert.ok(snapshot.metadata.collectedAt);
  });

  it("collects all metrics and isolates per-metric failures", async () => {
    nativeMock.getCpuTemperature = mock.fn(async () => {
      throw new Error("No thermal sensor");
    });

    const metrics = await collectMetrics();
    logResult("collectMetrics", metrics);
    assert.deepEqual(metrics.cpu, {
      available: true,
      data: { avgLoad: 0.5, currentLoad: 12.5, cpus: [{ load: 12.5 }] }
    });
    assert.deepEqual(metrics.memory, { available: true, data: { total: 16_000, free: 8_000 } });
    assert.deepEqual(metrics.cpuFrequency, {
      available: true,
      data: { min: 3.0, max: 3.4, avg: 3.2, cores: [3.2] }
    });
    assert.deepEqual(metrics.cpuTemperature, { available: false, error: "No thermal sensor" });
    assert.deepEqual(metrics.diskIO, { available: true, data: { rIO: 100, wIO: 50 } });
    assert.deepEqual(metrics.network, { available: true, data: [{ iface: "eth0", rx_bytes: 10 }] });
    assert.ok(metrics.metadata.collectedAt);
  });
});

describe("Errors & runtime helpers", () => {
  it("constructs GoSeekError via factory and constructor with default and custom code/cause", () => {
    const defaultErr = createGoSeekError("boom");
    assert.ok(defaultErr instanceof Error);
    assert.ok(defaultErr instanceof GoSeekError);
    assert.equal(isGoSeekError(defaultErr), true);
    assert.equal(defaultErr.name, "GoSeekError");
    assert.equal(defaultErr.code, "GO_SEEK_ERROR");

    const cause = new Error("root");
    const customErr = GoSeekError("denied", { code: "PERMISSION_DENIED", cause });
    assert.ok(customErr instanceof GoSeekError);
    assert.equal(customErr.code, "PERMISSION_DENIED");
    assert.equal(customErr.cause, cause);

    const newErr = new GoSeekError("constructed", { code: "UNSUPPORTED_PLATFORM" });
    assert.ok(newErr instanceof GoSeekError);
    assert.equal(newErr.code, "UNSUPPORTED_PLATFORM");
    assert.equal(isGoSeekError(new Error("plain")), false);
  });

  it("formats Error and non-Error values via asErrorInfo", () => {
    assert.deepEqual(asErrorInfo(new Error("fail")), { available: false, error: "fail" });
    assert.deepEqual(asErrorInfo("plain string"), { available: false, error: "plain string" });
    assert.deepEqual(asErrorInfo(42), { available: false, error: "42" });
  });

  it("detects node runtime", () => {
    const runtime = detectRuntime();
    logResult("detectRuntime", runtime);
    assert.equal(runtime, "node");
  });
});
