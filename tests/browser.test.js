import { describe, it, expect, vi, afterEach } from "vitest";
import { createGoSeek, createBrowserGoSeek, BrowserGoSeek } from "../src/adapters/browser.js";
import { logResult } from "./logHelper.js";

describe("Browser adapter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns limited browser capabilities", async () => {
    const client = createGoSeek();
    const capabilities = await client.getCapabilities();
    logResult("browser.getCapabilities", capabilities);
    expect(capabilities.runtime).toBe("browser");
    expect(capabilities.sections).toEqual(["system", "cpu"]);
    expect(capabilities.unsupported).toContain("bios");
    expect(capabilities.unsupported).toContain("usb");
  });

  it("returns a snapshot without requiring privileged APIs", async () => {
    const client = createGoSeek();
    const snapshot = await client.getSnapshot();
    logResult("browser.getSnapshot", snapshot);
    expect(snapshot.metadata.runtime).toBe("browser");
    expect(snapshot.system.available).toBe(true);
    expect(snapshot.cpu.available).toBe(true);
  });

  it("reads navigator hints when exposed", async () => {
    vi.stubGlobal("navigator", {
      userAgentData: { platform: "Windows" },
      platform: "Win32",
      userAgent: "TestBrowser/1.0",
      hardwareConcurrency: 12,
      deviceMemory: 8
    });

    const client = createGoSeek();
    const caps = await client.getCapabilities();
    expect(caps.hints).toEqual({
      userAgentData: true,
      deviceMemory: true,
      hardwareConcurrency: true
    });

    expect(await client.getSystemInfo()).toEqual({
      platform: "Windows",
      userAgent: "TestBrowser/1.0"
    });
    expect(await client.getCpuInfo()).toEqual({ logicalCores: 12 });

    const snapshot = await client.getSnapshot();
    logResult("browser.getSnapshot", snapshot);
    expect(snapshot.memory).toEqual({
      available: true,
      data: { approximateDeviceMemoryGB: 8 }
    });
  });

  it("marks deviceMemory unavailable when missing", async () => {
    vi.stubGlobal("navigator", {
      platform: "Linux",
      userAgent: "Minimal/1.0"
    });

    const client = createGoSeek();
    const snapshot = await client.getSnapshot();
    logResult("browser.getSnapshot", snapshot);
    expect(snapshot.memory).toEqual({
      available: false,
      data: { approximateDeviceMemoryGB: null }
    });
    expect(snapshot.cpu.data).toEqual({ logicalCores: null });
  });

  it("returns browser note for getMetrics and no-op dispose", async () => {
    const client = createGoSeek();
    const metrics = await client.getMetrics();
    logResult("browser.getMetrics", metrics);
    expect(metrics.metadata.runtime).toBe("browser");
    expect(metrics.note).toMatch(/not available/i);
    expect(() => client.dispose()).not.toThrow();

    const direct = createBrowserGoSeek();
    const alias = BrowserGoSeek();
    expect(typeof direct.getSnapshot).toBe("function");
    expect(typeof alias.getSnapshot).toBe("function");
  });

  it("handles undefined navigator gracefully in minimal runtimes", async () => {
    vi.stubGlobal("navigator", undefined);

    const client = createBrowserGoSeek();
    const caps = await client.getCapabilities();
    expect(caps.hints).toEqual({
      userAgentData: false,
      deviceMemory: false,
      hardwareConcurrency: false
    });

    const snapshot = await client.getSnapshot();
    expect(snapshot.system).toEqual({
      available: true,
      data: { platform: null, userAgent: null }
    });
    expect(snapshot.cpu).toEqual({
      available: true,
      data: { logicalCores: null }
    });
    expect(snapshot.memory).toEqual({
      available: false,
      data: { approximateDeviceMemoryGB: null }
    });
  });
});
