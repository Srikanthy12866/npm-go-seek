import { describe, it, expect } from "vitest";
import { createGoSeek } from "../src/adapters/browser.js";

describe("Browser adapter", () => {
  it("returns limited browser capabilities", async () => {
    const client = createGoSeek();
    const capabilities = await client.getCapabilities();
    expect(capabilities.runtime).toBe("browser");
    expect(capabilities.unsupported).toContain("bios");
  });

  it("returns a snapshot without requiring privileged APIs", async () => {
    const client = createGoSeek();
    const snapshot = await client.getSnapshot();
    expect(snapshot.metadata.runtime).toBe("browser");
    expect(snapshot.system.available).toBe(true);
  });
});