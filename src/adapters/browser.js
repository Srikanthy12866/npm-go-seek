/**
 * Browser adapter. Browser APIs expose only privacy-preserving, limited hints;
 * they cannot provide unrestricted motherboard, BIOS, USB, PCI or disk inventory.
 */
export class BrowserGoSeek {
  async getCapabilities() {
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

  async getSnapshot() {
    const nav = /** @type {(Navigator & { userAgentData?: { platform?: string }, deviceMemory?: number }) | undefined} */ (
      globalThis.navigator
    );
    return {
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
  }

  async getSystemInfo() {
    const snapshot = await this.getSnapshot();
    return snapshot.system.data;
  }

  async getCpuInfo() {
    const snapshot = await this.getSnapshot();
    return snapshot.cpu.data;
  }

  async getMetrics() {
    return {
      metadata: { runtime: "browser", collectedAt: new Date().toISOString() },
      note: "Detailed host metrics are not available through standard browser APIs."
    };
  }

  dispose() {}
}

export function createGoSeek() {
  return new BrowserGoSeek();
}