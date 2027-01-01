import { redactSnapshot } from "../core/redact.js";

export { redactSnapshot };

/**
 * Browser adapter. Browser APIs expose only privacy-preserving, limited hints;
 * they cannot provide unrestricted motherboard, BIOS, USB, PCI or disk inventory.
 */
export function createBrowserGoSeek() {
  /**
   * Return the limited capabilities supported in standard browser runtimes.
   */
  async function getCapabilities() {
    const nav = /** @type {(Navigator & { userAgentData?: { platform?: string }, deviceMemory?: number }) | undefined} */ (
      globalThis.navigator
    );
    return {
      runtime: "browser",
      sections: ["system", "cpu"],
      unsupported: ["motherboard", "bios", "gpuInventory", "diskInventory", "usb", "pci"],
      hints: {
        userAgentData: Boolean(nav?.userAgentData),
        deviceMemory: typeof nav?.deviceMemory === "number",
        hardwareConcurrency: typeof nav?.hardwareConcurrency === "number"
      }
    };
  }

  /** @param {{ redact?: boolean | import("../core/redact.js").RedactOptions }} [options] */
  async function getSnapshot(options = {}) {
    const nav = /** @type {(Navigator & { userAgentData?: { platform?: string }, deviceMemory?: number }) | undefined} */ (
      globalThis.navigator
    );
    const snapshot = {
      system: {
        available: true,
        data: {
          platform: nav?.userAgentData?.platform ?? nav?.platform ?? null,
          userAgent: nav?.userAgent ?? null
        }
      },
      cpu: {
        available: true,
        data: { logicalCores: nav?.hardwareConcurrency ?? null }
      },
      memory: {
        available: typeof nav?.deviceMemory === "number",
        data: { approximateDeviceMemoryGB: nav?.deviceMemory ?? null }
      },
      metadata: {
        runtime: "browser",
        collectedAt: new Date().toISOString()
      }
    };
    if (options?.redact) {
      return redactSnapshot(snapshot, typeof options.redact === "object" ? options.redact : undefined);
    }
    return snapshot;
  }

  /**
   * Return basic browser OS/platform hints (`{ platform, userAgent }`).
   */
  async function getSystemInfo() {
    const snapshot = await getSnapshot();
    return snapshot.system.data;
  }

  /**
   * Return logical CPU core count exposed by `navigator.hardwareConcurrency`.
   */
  async function getCpuInfo() {
    const snapshot = await getSnapshot();
    return snapshot.cpu.data;
  }

  /**
   * Return browser metadata explaining that detailed host metrics are unavailable.
   */
  async function getMetrics() {
    return {
      metadata: { runtime: "browser", collectedAt: new Date().toISOString() },
      note: "Detailed host metrics are not available through standard browser APIs."
    };
  }

  /**
   * No-op lifecycle cleanup to match the Node.js GoSeek client interface.
   */
  function dispose() {}

  return {
    getCapabilities,
    getSnapshot,
    getSystemInfo,
    getCpuInfo,
    getMetrics,
    redactSnapshot,
    dispose
  };
}

/**
 * Function-based factory alias for createBrowserGoSeek.
 * Works both with and without `new`.
 */
export function BrowserGoSeek() {
  return createBrowserGoSeek();
}

/**
 * Create a browser-safe Go-Seek client instance (alias for `createBrowserGoSeek`).
 */
export function createGoSeek() {
  return createBrowserGoSeek();
}