import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createGoSeek, createBrowserGoSeek, BrowserGoSeek } from "../src/adapters/browser.js";
import { logResult } from "./logHelper.js";

const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");

/** @param {unknown} value */
function setNavigator(value) {
  Object.defineProperty(globalThis, "navigator", {
    value,
    configurable: true,
    writable: true
  });
}

describe("Browser adapter", () => {
  afterEach(() => {
    if (originalNavigatorDescriptor) {
      Object.defineProperty(globalThis, "navigator", originalNavigatorDescriptor);
    } else {
      delete /** @type {Record<string, unknown>} */ (globalThis).navigator;
    }
  });

  it("returns limited browser capabilities", async () => {
    const client = createGoSeek();
    const capabilities = await client.getCapabilities();
    logResult("browser.getCapabilities", capabilities);
    assert.equal(capabilities.runtime, "browser");
    assert.deepEqual(capabilities.sections, ["system", "cpu"]);
    assert.ok(capabilities.unsupported.includes("bios"));
    assert.ok(capabilities.unsupported.includes("usb"));
  });

  it("returns a snapshot without requiring privileged APIs", async () => {
    const client = createGoSeek();
    const snapshot = await client.getSnapshot();
    logResult("browser.getSnapshot", snapshot);
    assert.equal(snapshot.metadata.runtime, "browser");
    assert.equal(snapshot.system.available, true);
    assert.equal(snapshot.cpu.available, true);
  });

  it("reads navigator hints when exposed", async () => {
    setNavigator({
      userAgentData: { platform: "Windows" },
      platform: "Win32",
      userAgent: "TestBrowser/1.0",
      hardwareConcurrency: 12,
      deviceMemory: 8
    });

    const client = createGoSeek();
    const caps = await client.getCapabilities();
    assert.deepEqual(caps.hints, {
      userAgentData: true,
      deviceMemory: true,
      hardwareConcurrency: true
    });

    assert.deepEqual(await client.getSystemInfo(), {
      platform: "Windows",
      userAgent: "TestBrowser/1.0"
    });
    assert.deepEqual(await client.getCpuInfo(), { logicalCores: 12 });

    const snapshot = await client.getSnapshot();
    logResult("browser.getSnapshot", snapshot);
    assert.deepEqual(snapshot.memory, {
      available: true,
      data: { approximateDeviceMemoryGB: 8 }
    });
  });

  it("marks deviceMemory unavailable when missing", async () => {
    setNavigator({
      platform: "Linux",
      userAgent: "Minimal/1.0"
    });

    const client = createGoSeek();
    const snapshot = await client.getSnapshot();
    logResult("browser.getSnapshot", snapshot);
    assert.deepEqual(snapshot.memory, {
      available: false,
      data: { approximateDeviceMemoryGB: null }
    });
    assert.deepEqual(snapshot.cpu.data, { logicalCores: null });
  });

  it("returns browser note for getMetrics and no-op dispose", async () => {
    const client = createGoSeek();
    const metrics = await client.getMetrics();
    logResult("browser.getMetrics", metrics);
    assert.equal(metrics.metadata.runtime, "browser");
    assert.match(metrics.note, /not available/i);
    assert.doesNotThrow(() => client.dispose());

    const direct = createBrowserGoSeek();
    const alias = BrowserGoSeek();
    assert.equal(typeof direct.getSnapshot, "function");
    assert.equal(typeof alias.getSnapshot, "function");
  });

  it("handles undefined navigator gracefully in minimal runtimes", async () => {
    setNavigator(undefined);

    const client = createBrowserGoSeek();
    const caps = await client.getCapabilities();
    assert.deepEqual(caps.hints, {
      userAgentData: false,
      deviceMemory: false,
      hardwareConcurrency: false
    });

    const snapshot = await client.getSnapshot();
    assert.deepEqual(snapshot.system, {
      available: true,
      data: { platform: null, userAgent: null }
    });
    assert.deepEqual(snapshot.cpu, {
      available: true,
      data: { logicalCores: null }
    });
    assert.deepEqual(snapshot.memory, {
      available: false,
      data: { approximateDeviceMemoryGB: null }
    });
  });
});
