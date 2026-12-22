import { describe, it, expect } from "vitest";
import { createGoSeek, GoSeek } from "../src/index.js";

describe("Go-Seek public API", () => {
  it("creates a GoSeek instance", () => {
    expect(createGoSeek()).toBeInstanceOf(GoSeek);
  });

  it("exposes capabilities", async () => {
    const client = createGoSeek();
    const capabilities = await client.getCapabilities();
    expect(capabilities.runtime).toBe("node");
    expect(capabilities.sections).toContain("cpu");
    client.dispose();
  });

  it("rejects use after dispose", async () => {
    const client = createGoSeek();
    client.dispose();
    await expect(client.getCpuInfo()).rejects.toThrow(/disposed/);
  });
});