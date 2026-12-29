import { describe, it, expect, vi } from "vitest";
import { createGoSeek, GoSeekError, ELEVATED_SECTIONS } from "../src/index.js";
import { logResult } from "./logHelper.js";
import {
  buildWindowsScript,
  buildWindowsElevationCommand,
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
    logResult("elevated.getCapabilities", caps);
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
    logResult("elevated.parsePosixOutput (linux)", parsed);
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

  it("includes /sys and /proc fallbacks for minimal Linux systems", () => {
    const script = buildPosixScript("linux", ["gpu", "disks", "usb", "pci", "thermal"], "/tmp/out.txt", "B");
    expect(script).toContain("/sys/bus/pci/devices");
    expect(script).toContain("/sys/bus/usb/devices");
    expect(script).toContain("/sys/block");
    expect(script).toContain("/sys/class/hwmon");
  });

  it("shares macOS SPHardwareDataType output between bios and motherboard", () => {
    const boundary = "GOSEEK_MAC";
    const script = buildPosixScript("darwin", ["bios", "motherboard"], "/tmp/out.txt", boundary);
    expect(script).toContain("system_profiler SPHardwareDataType -json");

    const sample = `\n${boundary}:bios\n{"SPHardwareDataType":[{"machine_model":"Mac14,2"}]}`;
    const parsed = parsePosixOutput(sample, boundary, ["bios", "motherboard"], "darwin");
    logResult("elevated.parsePosixOutput (darwin)", parsed);
    expect(parsed.bios.available).toBe(true);
    expect(parsed.motherboard.available).toBe(true);
    expect(parsed.motherboard.data).toEqual(parsed.bios.data);
  });

  it("handles invalid JSON, missing sections, and key-value sections in parsePosixOutput", () => {
    const boundary = "GOSEEK_EDGE";
    const sample = [
      "",
      `${boundary}:cpu`,
      "brand=Apple M2",
      "physicalCores=8",
      "logicalCores=8",
      `${boundary}:memory`,
      "{not-valid-json",
      `${boundary}:thermal`,
      ""
    ].join("\n");

    const parsed = parsePosixOutput(sample, boundary, ["cpu", "memory", "thermal", "usb"], "darwin");
    expect(parsed.cpu).toEqual({
      available: true,
      data: { brand: "Apple M2", physicalCores: "8", logicalCores: "8" }
    });
    expect(parsed.memory).toEqual({ available: true, data: "{not-valid-json" });
    expect(parsed.thermal.available).toBe(false);
    expect(parsed.usb.available).toBe(false);
  });

  it("builds Windows script for all elevated sections", () => {
    const script = buildWindowsScript([...ELEVATED_SECTIONS], "C:\\temp\\all.json");
    expect(script).toContain("Win32_OperatingSystem");
    expect(script).toContain("Win32_BIOS");
    expect(script).toContain("Win32_BaseBoard");
    expect(script).toContain("Win32_Processor");
    expect(script).toContain("Win32_PhysicalMemory");
    expect(script).toContain("Win32_VideoController");
    expect(script).toContain("Win32_DiskDrive");
    expect(script).toContain("Get-PnpDevice -Class USB");
    expect(script).toContain("PCI*");
    expect(script).toContain("MSAcpi_ThermalZoneTemperature");
  });

  it("detects numeric permission error codes and handles null/undefined", () => {
    expect(isPermissionDeniedError(null)).toBe(false);
    expect(isPermissionDeniedError(undefined)).toBe(false);
    expect(isPermissionDeniedError({ code: 126, message: "denied" })).toBe(true);
    expect(isPermissionDeniedError({ code: 127, message: "missing" })).toBe(true);
    expect(isPermissionDeniedError({ stderr: "user is not in the sudoers file" })).toBe(true);
    expect(isPermissionDeniedError({ message: "authentication failed" })).toBe(true);
    expect(isPermissionDeniedError({ message: "error 1223" })).toBe(true);
  });

  it("quotes script paths with spaces in Windows UAC elevation command", () => {
    const cmd = buildWindowsElevationCommand("C:\\Users\\John Doe\\AppData\\Local\\Temp\\collect.ps1");
    expect(cmd).toContain("'\"C:\\Users\\John Doe\\AppData\\Local\\Temp\\collect.ps1\"'");
  });

  it("uses exit-0 conditionals in Linux POSIX script so missing trailing DMI files do not fail the section", () => {
    const script = buildPosixScript("linux", ["bios", "motherboard", "usb", "pci", "thermal"], "/tmp/out.txt", "B");
    expect(script).toContain("if [ -r /sys/class/dmi/id/$f ]; then");
    expect(script).not.toContain("[ -r /sys/class/dmi/id/$f ] &&");
  });

  it("emits key=value system output and fails thermal honestly on macOS POSIX script", () => {
    const boundary = "GOSEEK_MAC_SYS";
    const script = buildPosixScript("darwin", ["system", "thermal"], "/tmp/out.txt", boundary);
    expect(script).toContain("productName=%s");
    expect(script).toContain("productVersion=%s");
    expect(script).toContain("buildVersion=%s");
    expect(script).toContain("model=%s");
    expect(script).not.toContain('echo "thermal unavailable"');

    const sample = [
      "",
      `${boundary}:system`,
      "productName=macOS",
      "productVersion=15.1",
      "buildVersion=24B83",
      "model=Mac14,2",
      `${boundary}:thermal`,
      "__GOSEEK_ERR__"
    ].join("\n");

    const parsed = parsePosixOutput(sample, boundary, ["system", "thermal"], "darwin");
    expect(parsed.system).toEqual({
      available: true,
      data: {
        productName: "macOS",
        productVersion: "15.1",
        buildVersion: "24B83",
        model: "Mac14,2"
      }
    });
    expect(parsed.thermal.available).toBe(false);
  });

  it("rejects with UNSUPPORTED_PLATFORM on unsupported operating systems", async () => {
    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", { value: "freebsd", configurable: true });
    try {
      await expect(collectElevatedSnapshot({ sections: ["bios"] })).rejects.toMatchObject({
        name: "GoSeekError",
        code: "UNSUPPORTED_PLATFORM"
      });
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
    }
  });

  it("escapes paths containing both spaces and single quotes in Windows UAC command", () => {
    const cmd = buildWindowsElevationCommand("C:\\Users\\O'Brien Jr\\Temp\\collect.ps1");
    expect(cmd).toContain("'\"C:\\Users\\O''Brien Jr\\Temp\\collect.ps1\"'");
  });

  it("parses CRLF-delimited output cleanly in parsePosixOutput", () => {
    const boundary = "GOSEEK_CRLF";
    const sample = [
      "",
      `${boundary}:bios`,
      "bios_vendor=TestVendor",
      'bios_version="2.0.1"',
      `${boundary}:thermal`,
      "x86_pkg_temp=48000"
    ].join("\r\n");

    const parsed = parsePosixOutput(sample, boundary, ["bios", "thermal"], "linux");
    expect(parsed.bios).toEqual({
      available: true,
      data: { bios_vendor: "TestVendor", bios_version: "2.0.1" }
    });
    expect(parsed.thermal).toEqual({
      available: true,
      data: { x86_pkg_temp: "48000" }
    });
  });
});
