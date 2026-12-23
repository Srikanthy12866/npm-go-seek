import { describe, it, expect, vi } from "vitest";
import { createGoSeek, GoSeekError, ELEVATED_SECTIONS } from "../src/index.js";
import {
  buildWindowsScript,
  buildPosixScript,
  parsePosixOutput,
  isPermissionDeniedError,
  collectElevatedSnapshot
} from "../src/core/elevated.js";

describe("Elevated snapshot", () => {
  it("exposes ELEVATED_SECTIONS including firmware and thermal", () => {
    expect(ELEVATED_SECTIONS).toContain("bios");
    expect(ELEVATED_SECTIONS).toContain("motherboard");
    expect(ELEVATED_SECTIONS).toContain("thermal");
  });

  it("reports elevatedSnapshot capability on desktop/server OSes", async () => {
    const client = createGoSeek();
    const caps = await client.getCapabilities();
    expect(caps.elevatedSnapshot).toBe(true);
    client.dispose();
  });

  it("aborts cleanly with PERMISSION_DENIED when confirm returns false", async () => {
    const client = createGoSeek();
    const confirm = vi.fn().mockReturnValue(false);

    await expect(
      client.getElevatedSnapshot({ confirm, sections: ["bios"] })
    ).rejects.toMatchObject({
      name: "GoSeekError",
      code: "PERMISSION_DENIED"
    });

    expect(confirm).toHaveBeenCalledTimes(1);
    client.dispose();
  });

  it("supports async confirm callback returning false", async () => {
    await expect(
      collectElevatedSnapshot({ confirm: async () => false, sections: ["motherboard"] })
    ).rejects.toBeInstanceOf(GoSeekError);
  });

  it("throws TypeError when no valid sections are provided", async () => {
    await expect(
      collectElevatedSnapshot({ sections: ["nonexistent"] })
    ).rejects.toThrow(/No valid sections/);
  });

  it("rejects getElevatedSnapshot after dispose", async () => {
    const client = createGoSeek();
    client.dispose();
    await expect(client.getElevatedSnapshot()).rejects.toThrow(/disposed/);
  });

  it("detects OS permission denied / cancellation messages", () => {
    expect(isPermissionDeniedError(new Error("The operation was canceled by the user."))).toBe(true);
    expect(isPermissionDeniedError(new Error("User canceled."))).toBe(true);
    expect(isPermissionDeniedError(new Error("sudo: a password is required"))).toBe(true);
    expect(isPermissionDeniedError(new Error("Not authorized"))).toBe(true);
    expect(isPermissionDeniedError(new Error("Some other error"))).toBe(false);
  });

  it("builds Windows PowerShell script with escaped paths and selected sections", () => {
    const script = buildWindowsScript(["bios", "thermal"], "C:\\temp\\user's dir\\out.json");
    expect(script).toContain("Win32_BIOS");
    expect(script).toContain("MSAcpi_ThermalZoneTemperature");
    expect(script).not.toContain("Win32_BaseBoard");
    expect(script).toContain("'C:\\temp\\user''s dir\\out.json'");
  });

  it("builds and parses Linux POSIX script output", () => {
    const boundary = "GOSEEK_TEST_BOUNDARY";
    const script = buildPosixScript("linux", ["bios", "disks", "usb"], "/tmp/out.txt", boundary);
    expect(script).toContain("/sys/class/dmi/id");
    expect(script).toContain("lsblk -J");

    const sample = [
      "",
      `${boundary}:bios`,
      "bios_vendor=American Megatrends",
      'bios_version="1.2.3"',
      `${boundary}:disks`,
      '{"blockdevices":[{"name":"nvme0n1"}]}',
      `${boundary}:usb`,
      "__GOSEEK_ERR__"
    ].join("\n");

    const parsed = parsePosixOutput(sample, boundary, ["bios", "disks", "usb"], "linux");
    expect(parsed.bios).toEqual({
      available: true,
      data: { bios_vendor: "American Megatrends", bios_version: "1.2.3" }
    });
    expect(parsed.disks).toEqual({
      available: true,
      data: { blockdevices: [{ name: "nvme0n1" }] }
    });
    expect(parsed.usb.available).toBe(false);
  });

  it("shares macOS SPHardwareDataType output between bios and motherboard", () => {
    const boundary = "GOSEEK_MAC";
    const script = buildPosixScript("darwin", ["bios", "motherboard"], "/tmp/out.txt", boundary);
    expect(script).toContain("system_profiler SPHardwareDataType -json");

    const sample = `\n${boundary}:bios\n{"SPHardwareDataType":[{"machine_model":"Mac14,2"}]}`;
    const parsed = parsePosixOutput(sample, boundary, ["bios", "motherboard"], "darwin");
    expect(parsed.bios.available).toBe(true);
    expect(parsed.motherboard.available).toBe(true);
    expect(parsed.motherboard.data).toEqual(parsed.bios.data);
  });
});
