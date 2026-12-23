import { describe, it, expect, vi, beforeEach } from "vitest";

const siMock = vi.hoisted(() => ({
  osInfo: vi.fn(),
  cpu: vi.fn(),
  mem: vi.fn(),
  baseboard: vi.fn(),
  bios: vi.fn(),
  gpu: vi.fn(),
  displays: vi.fn(),
  diskLayout: vi.fn(),
  fsSize: vi.fn(),
  networkInterfaces: vi.fn(),
  usb: vi.fn(),
  pci: vi.fn(),
  cpuCurrentLoad: vi.fn(),
  cpuCurrentSpeed: vi.fn(),
  cpuTemperature: vi.fn(),
  disksIO: vi.fn(),
  networkStats: vi.fn()
}));

const elevatedMock = vi.hoisted(() => ({
  collectElevatedSnapshot: vi.fn()
}));

vi.mock("systeminformation", () => siMock);
vi.mock("../src/core/elevated.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    collectElevatedSnapshot: elevatedMock.collectElevatedSnapshot
  };
});

import { createGoSeek, GoSeek, GoSeekError } from "../src/index.js";
import { asErrorInfo } from "../src/core/errors.js";
import { detectRuntime } from "../src/core/runtime.js";
import {
  AVAILABLE_SECTIONS,
  collectSection,
  collectSnapshot,
  collectMetrics
} from "../src/core/collector.js";

describe("Go-Seek public API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    siMock.osInfo.mockResolvedValue({ platform: "linux", distro: "Ubuntu" });
    siMock.cpu.mockResolvedValue({ brand: "Test CPU", cores: 8 });
    siMock.mem.mockResolvedValue({ total: 16_000, free: 8_000 });
    siMock.baseboard.mockResolvedValue({ manufacturer: "TestBoard" });
    siMock.bios.mockResolvedValue({ vendor: "TestBIOS", version: "1.0" });
    siMock.gpu.mockResolvedValue([]);
    siMock.displays.mockResolvedValue([]);
    siMock.diskLayout.mockResolvedValue([{ device: "/dev/sda" }]);
    siMock.fsSize.mockResolvedValue([{ fs: "/dev/sda1", mount: "/" }]);
    siMock.networkInterfaces.mockResolvedValue([{ iface: "eth0" }]);
    siMock.usb.mockResolvedValue([{ name: "Keyboard" }]);
    siMock.pci.mockResolvedValue([{ type: "VGA" }]);
    siMock.cpuCurrentLoad.mockResolvedValue({ currentLoad: 12.5 });
    siMock.cpuCurrentSpeed.mockResolvedValue({ avg: 3.2 });
    siMock.cpuTemperature.mockResolvedValue({ main: 45 });
    siMock.disksIO.mockResolvedValue({ rIO: 100, wIO: 50 });
    siMock.networkStats.mockResolvedValue([{ iface: "eth0", rx_sec: 10 }]);
  });

  it("creates a GoSeek instance", () => {
    expect(createGoSeek()).toBeInstanceOf(GoSeek);
  });

  it("exposes capabilities", async () => {
    const client = createGoSeek();
    const capabilities = await client.getCapabilities();
    expect(capabilities.runtime).toBe("node");
    expect(capabilities.sections).toContain("cpu");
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
    expect(await client.getSystemInfo()).toEqual({ platform: "linux", distro: "Ubuntu" });
    expect(await client.getCpuInfo()).toEqual({ brand: "Test CPU", cores: 8 });
    expect(await client.getMemoryInfo()).toEqual({ total: 16_000, free: 8_000 });
    expect(await client.getMotherboardInfo()).toEqual({ manufacturer: "TestBoard" });
    expect(await client.getBiosInfo()).toEqual({ vendor: "TestBIOS", version: "1.0" });
    expect(await client.getGpuInfo()).toEqual({ controllers: [], displays: [] });
    expect(await client.getDiskInfo()).toEqual({
      layout: [{ device: "/dev/sda" }],
      filesystems: [{ fs: "/dev/sda1", mount: "/" }]
    });
    expect(await client.getNetworkInfo()).toEqual([{ iface: "eth0" }]);
    expect(await client.getUsbDevices()).toEqual([{ name: "Keyboard" }]);
    expect(await client.getPciDevices()).toEqual([{ type: "VGA" }]);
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

  it("rejects unknown section in collectSection", async () => {
    expect(AVAILABLE_SECTIONS.length).toBe(10);
    await expect(collectSection("unknown")).rejects.toThrow(TypeError);
  });

  it("deduplicates sections and isolates failures in collectSnapshot", async () => {
    siMock.bios.mockRejectedValueOnce(new Error("BIOS blocked"));

    const snapshot = await collectSnapshot({
      sections: ["cpu", "cpu", "bios", "nonexistent"]
    });

    expect(siMock.cpu).toHaveBeenCalledTimes(1);
    expect(snapshot.cpu).toEqual({ available: true, data: { brand: "Test CPU", cores: 8 } });
    expect(snapshot.bios).toEqual({ available: false, error: "BIOS blocked" });
    expect(snapshot.nonexistent.available).toBe(false);
    expect(snapshot.metadata.runtime).toBe("node");
    expect(snapshot.metadata.collectedAt).toBeTruthy();
  });

  it("collects all metrics and isolates per-metric failures", async () => {
    siMock.cpuTemperature.mockRejectedValueOnce(new Error("No thermal sensor"));

    const metrics = await collectMetrics();
    expect(metrics.cpu).toEqual({ available: true, data: { currentLoad: 12.5 } });
    expect(metrics.memory).toEqual({ available: true, data: { total: 16_000, free: 8_000 } });
    expect(metrics.cpuFrequency).toEqual({ available: true, data: { avg: 3.2 } });
    expect(metrics.cpuTemperature).toEqual({ available: false, error: "No thermal sensor" });
    expect(metrics.diskIO).toEqual({ available: true, data: { rIO: 100, wIO: 50 } });
    expect(metrics.network).toEqual({ available: true, data: [{ iface: "eth0", rx_sec: 10 }] });
    expect(metrics.metadata.collectedAt).toBeTruthy();
  });
});

describe("Errors & runtime helpers", () => {
  it("constructs GoSeekError with default and custom code/cause", () => {
    const defaultErr = new GoSeekError("boom");
    expect(defaultErr.name).toBe("GoSeekError");
    expect(defaultErr.code).toBe("GO_SEEK_ERROR");

    const cause = new Error("root");
    const customErr = new GoSeekError("denied", { code: "PERMISSION_DENIED", cause });
    expect(customErr.code).toBe("PERMISSION_DENIED");
    expect(customErr.cause).toBe(cause);
  });

  it("formats Error and non-Error values via asErrorInfo", () => {
    expect(asErrorInfo(new Error("fail"))).toEqual({ available: false, error: "fail" });
    expect(asErrorInfo("plain string")).toEqual({ available: false, error: "plain string" });
    expect(asErrorInfo(42)).toEqual({ available: false, error: "42" });
  });

  it("detects node runtime", () => {
    expect(detectRuntime()).toBe("node");
  });
});
