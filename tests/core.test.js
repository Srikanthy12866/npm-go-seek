import { describe, it, expect, vi, beforeEach } from "vitest";

const nativeMock = vi.hoisted(() => ({
  getSystemInfo: vi.fn(),
  getCpuInfo: vi.fn(),
  getMemoryInfo: vi.fn(),
  getMotherboardInfo: vi.fn(),
  getBiosInfo: vi.fn(),
  getGpuInfo: vi.fn(),
  getDiskInfo: vi.fn(),
  getNetworkInfo: vi.fn(),
  getUsbDevices: vi.fn(),
  getPciDevices: vi.fn(),
  getInstalledSoftware: vi.fn(),
  getCpuTemperature: vi.fn(),
  getDiskIO: vi.fn(),
  getNetworkStats: vi.fn()
}));

const elevatedMock = vi.hoisted(() => ({
  collectElevatedSnapshot: vi.fn()
}));

vi.mock("../src/core/native/index.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getNativeProvider: () => nativeMock,
    getCpuLoadFromOs: () => ({ avgLoad: 0.5, currentLoad: 12.5, cpus: [{ load: 12.5 }] }),
    getCpuSpeedFromOs: () => ({ min: 3.0, max: 3.4, avg: 3.2, cores: [3.2] })
  };
});

vi.mock("../src/core/elevated.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    collectElevatedSnapshot: elevatedMock.collectElevatedSnapshot
  };
});

import { createGoSeek, GoSeek, GoSeekError, createGoSeekError, isGoSeekError } from "../src/index.js";
import { logResult } from "./logHelper.js";
import { asErrorInfo } from "../src/core/errors.js";
import { detectRuntime } from "../src/core/runtime.js";
import {
  AVAILABLE_SECTIONS,
  OPTIONAL_SECTIONS,
  parseDpkgStatus,
  collectSection,
  collectSnapshot,
  collectMetrics
} from "../src/core/collector.js";

describe("Go-Seek public API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nativeMock.getSystemInfo.mockResolvedValue({ platform: "linux", distro: "Ubuntu" });
    nativeMock.getCpuInfo.mockResolvedValue({ brand: "Test CPU", cores: 8 });
    nativeMock.getMemoryInfo.mockResolvedValue({ total: 16_000, free: 8_000 });
    nativeMock.getMotherboardInfo.mockResolvedValue({ manufacturer: "TestBoard" });
    nativeMock.getBiosInfo.mockResolvedValue({ vendor: "TestBIOS", version: "1.0" });
    nativeMock.getGpuInfo.mockResolvedValue({ controllers: [], displays: [] });
    nativeMock.getDiskInfo.mockResolvedValue({
      layout: [{ device: "/dev/sda" }],
      filesystems: [{ fs: "/dev/sda1", mount: "/" }]
    });
    nativeMock.getNetworkInfo.mockResolvedValue([{ iface: "eth0" }]);
    nativeMock.getUsbDevices.mockResolvedValue([{ name: "Keyboard" }]);
    nativeMock.getPciDevices.mockResolvedValue([{ type: "VGA" }]);
    nativeMock.getInstalledSoftware.mockResolvedValue([{ name: "node", version: "24.0.0" }]);
    nativeMock.getCpuTemperature.mockResolvedValue({ main: 45 });
    nativeMock.getDiskIO.mockResolvedValue({ rIO: 100, wIO: 50 });
    nativeMock.getNetworkStats.mockResolvedValue([{ iface: "eth0", rx_bytes: 10 }]);
  });

  it("creates a function-based GoSeek client via createGoSeek() and GoSeek()", () => {
    const client = createGoSeek();
    const aliasClient = GoSeek();
    expect(typeof client.getSnapshot).toBe("function");
    expect(typeof client.dispose).toBe("function");
    expect(typeof aliasClient.getSnapshot).toBe("function");
    client.dispose();
    aliasClient.dispose();
  });

  it("exposes capabilities with zero-dependency note", async () => {
    const client = createGoSeek();
    const capabilities = await client.getCapabilities();
    logResult("getCapabilities", capabilities);
    expect(capabilities.runtime).toBe("node");
    expect(capabilities.sections).toContain("cpu");
    expect(capabilities.optionalSections).toEqual(["software"]);
    expect(capabilities.metrics).toEqual([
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
      software: await client.getInstalledSoftware()
    };
    logResult("individualSections", sections);
    expect(sections.system).toEqual({ platform: "linux", distro: "Ubuntu" });
    expect(sections.cpu).toEqual({ brand: "Test CPU", cores: 8 });
    expect(sections.memory).toEqual({ total: 16_000, free: 8_000 });
    expect(sections.motherboard).toEqual({ manufacturer: "TestBoard" });
    expect(sections.bios).toEqual({ vendor: "TestBIOS", version: "1.0" });
    expect(sections.gpu).toEqual({ controllers: [], displays: [] });
    expect(sections.disks).toEqual({
      layout: [{ device: "/dev/sda" }],
      filesystems: [{ fs: "/dev/sda1", mount: "/" }]
    });
    expect(sections.network).toEqual([{ iface: "eth0" }]);
    expect(sections.usb).toEqual([{ name: "Keyboard" }]);
    expect(sections.pci).toEqual([{ type: "VGA" }]);
    expect(sections.software).toEqual([{ name: "node", version: "24.0.0" }]);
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
      await expect(invoke()).rejects.toThrow(/disposed/);
    }
    expect(() => client.startMonitoring()).toThrow(/disposed/);
  });

  it("caches getElevatedSnapshot results by section set and supports forceRefresh / clearElevatedCache", async () => {
    elevatedMock.collectElevatedSnapshot
      .mockResolvedValueOnce({ bios: { available: true, data: { v: 1 } }, metadata: { elevated: true } })
      .mockResolvedValueOnce({ bios: { available: true, data: { v: 2 } }, metadata: { elevated: true } })
      .mockResolvedValueOnce({ motherboard: { available: true, data: { m: 1 } }, metadata: { elevated: true } })
      .mockResolvedValueOnce({ bios: { available: true, data: { v: 3 } }, metadata: { elevated: true } });

    const client = createGoSeek();

    const first = await client.getElevatedSnapshot({ sections: ["bios", "bios"] });
    const cached = await client.getElevatedSnapshot({ sections: ["bios"] });
    expect(first).toEqual(cached);
    expect(elevatedMock.collectElevatedSnapshot).toHaveBeenCalledTimes(1);

    const refreshed = await client.getElevatedSnapshot({ sections: ["bios"], forceRefresh: true });
    expect(refreshed.bios.data).toEqual({ v: 2 });
    expect(elevatedMock.collectElevatedSnapshot).toHaveBeenCalledTimes(2);

    const otherSection = await client.getElevatedSnapshot({ sections: ["motherboard"] });
    expect(otherSection.motherboard.data).toEqual({ m: 1 });
    expect(elevatedMock.collectElevatedSnapshot).toHaveBeenCalledTimes(3);

    client.clearElevatedCache();
    const afterClear = await client.getElevatedSnapshot({ sections: ["bios"], cache: false });
    expect(afterClear.bios.data).toEqual({ v: 3 });
    expect(elevatedMock.collectElevatedSnapshot).toHaveBeenCalledTimes(4);

    client.dispose();
  });

  it("rejects unknown section in collectSection and keeps software opt-in", async () => {
    expect(AVAILABLE_SECTIONS.length).toBe(10);
    expect(OPTIONAL_SECTIONS).toEqual(["software"]);
    expect(AVAILABLE_SECTIONS).not.toContain("software");
    await expect(collectSection("unknown")).rejects.toThrow(TypeError);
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
    expect(parsed).toEqual([
      { name: "curl", version: "8.5.0-2ubuntu10", arch: "amd64" }
    ]);
  });

  it("deduplicates sections and isolates failures in collectSnapshot", async () => {
    nativeMock.getBiosInfo.mockRejectedValueOnce(new Error("BIOS blocked"));

    const snapshot = await collectSnapshot({
      sections: ["cpu", "cpu", "bios", "nonexistent"]
    });
    logResult("collectSnapshot", snapshot);

    expect(nativeMock.getCpuInfo).toHaveBeenCalledTimes(1);
    expect(snapshot.cpu).toEqual({ available: true, data: { brand: "Test CPU", cores: 8 } });
    expect(snapshot.bios).toEqual({ available: false, error: "BIOS blocked" });
    expect(snapshot.nonexistent.available).toBe(false);
    expect(snapshot.metadata.runtime).toBe("node");
    expect(snapshot.metadata.collectedAt).toBeTruthy();
  });

  it("collects all metrics and isolates per-metric failures", async () => {
    nativeMock.getCpuTemperature.mockRejectedValueOnce(new Error("No thermal sensor"));

    const metrics = await collectMetrics();
    logResult("collectMetrics", metrics);
    expect(metrics.cpu).toEqual({
      available: true,
      data: { avgLoad: 0.5, currentLoad: 12.5, cpus: [{ load: 12.5 }] }
    });
    expect(metrics.memory).toEqual({ available: true, data: { total: 16_000, free: 8_000 } });
    expect(metrics.cpuFrequency).toEqual({
      available: true,
      data: { min: 3.0, max: 3.4, avg: 3.2, cores: [3.2] }
    });
    expect(metrics.cpuTemperature).toEqual({ available: false, error: "No thermal sensor" });
    expect(metrics.diskIO).toEqual({ available: true, data: { rIO: 100, wIO: 50 } });
    expect(metrics.network).toEqual({ available: true, data: [{ iface: "eth0", rx_bytes: 10 }] });
    expect(metrics.metadata.collectedAt).toBeTruthy();
  });
});

describe("Errors & runtime helpers", () => {
  it("constructs GoSeekError via factory and constructor with default and custom code/cause", () => {
    const defaultErr = createGoSeekError("boom");
    expect(defaultErr).toBeInstanceOf(Error);
    expect(defaultErr).toBeInstanceOf(GoSeekError);
    expect(isGoSeekError(defaultErr)).toBe(true);
    expect(defaultErr.name).toBe("GoSeekError");
    expect(defaultErr.code).toBe("GO_SEEK_ERROR");

    const cause = new Error("root");
    const customErr = GoSeekError("denied", { code: "PERMISSION_DENIED", cause });
    expect(customErr).toBeInstanceOf(GoSeekError);
    expect(customErr.code).toBe("PERMISSION_DENIED");
    expect(customErr.cause).toBe(cause);

    const newErr = new GoSeekError("constructed", { code: "UNSUPPORTED_PLATFORM" });
    expect(newErr).toBeInstanceOf(GoSeekError);
    expect(newErr.code).toBe("UNSUPPORTED_PLATFORM");
    expect(isGoSeekError(new Error("plain"))).toBe(false);
  });

  it("formats Error and non-Error values via asErrorInfo", () => {
    expect(asErrorInfo(new Error("fail"))).toEqual({ available: false, error: "fail" });
    expect(asErrorInfo("plain string")).toEqual({ available: false, error: "plain string" });
    expect(asErrorInfo(42)).toEqual({ available: false, error: "42" });
  });

  it("detects node runtime", () => {
    const runtime = detectRuntime();
    logResult("detectRuntime", runtime);
    expect(runtime).toBe("node");
  });
});
