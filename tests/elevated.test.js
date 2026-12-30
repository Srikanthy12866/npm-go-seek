import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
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
    assert.ok(ELEVATED_SECTIONS.includes("bios"));
    assert.ok(ELEVATED_SECTIONS.includes("motherboard"));
    assert.ok(ELEVATED_SECTIONS.includes("thermal"));
  });

  it("reports elevatedSnapshot capability on desktop/server OSes", async () => {
    const client = createGoSeek();
    const caps = await client.getCapabilities();
    logResult("elevated.getCapabilities", caps);
    assert.equal(caps.elevatedSnapshot, true);
    client.dispose();
  });

  it("aborts cleanly with PERMISSION_DENIED when confirm returns false", async () => {
    const client = createGoSeek();
    const confirm = mock.fn(() => false);

    await assert.rejects(
      () => client.getElevatedSnapshot({ confirm, sections: ["bios"] }),
      { name: "GoSeekError", code: "PERMISSION_DENIED" }
    );

    assert.equal(confirm.mock.callCount(), 1);
    client.dispose();
  });

  it("supports async confirm callback returning false", async () => {
    await assert.rejects(
      () => collectElevatedSnapshot({ confirm: async () => false, sections: ["motherboard"] }),
      GoSeekError
    );
  });

  it("throws TypeError when no valid sections are provided", async () => {
    await assert.rejects(
      () => collectElevatedSnapshot({ sections: ["nonexistent"] }),
      /No valid sections/
    );
  });

  it("rejects getElevatedSnapshot after dispose", async () => {
    const client = createGoSeek();
    client.dispose();
    await assert.rejects(() => client.getElevatedSnapshot(), /disposed/);
  });

  it("detects OS permission denied / cancellation messages", () => {
    assert.equal(isPermissionDeniedError(new Error("The operation was canceled by the user.")), true);
    assert.equal(isPermissionDeniedError(new Error("User canceled.")), true);
    assert.equal(isPermissionDeniedError(new Error("sudo: a password is required")), true);
    assert.equal(isPermissionDeniedError(new Error("Not authorized")), true);
    assert.equal(isPermissionDeniedError(new Error("Some other error")), false);
  });

  it("builds Windows PowerShell script with escaped paths and selected sections", () => {
    const script = buildWindowsScript(["bios", "thermal"], "C:\\temp\\user's dir\\out.json");
    assert.ok(script.includes("Win32_BIOS"));
    assert.ok(script.includes("MSAcpi_ThermalZoneTemperature"));
    assert.ok(!script.includes("Win32_BaseBoard"));
    assert.ok(script.includes("'C:\\temp\\user''s dir\\out.json'"));
  });

  it("builds and parses Linux POSIX script output", () => {
    const boundary = "GOSEEK_TEST_BOUNDARY";
    const script = buildPosixScript("linux", ["bios", "disks", "usb"], "/tmp/out.txt", boundary);
    assert.ok(script.includes("/sys/class/dmi/id"));
    assert.ok(script.includes("lsblk -J"));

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
    assert.deepEqual(parsed.bios, {
      available: true,
      data: { bios_vendor: "American Megatrends", bios_version: "1.2.3" }
    });
    assert.deepEqual(parsed.disks, {
      available: true,
      data: { blockdevices: [{ name: "nvme0n1" }] }
    });
    assert.equal(parsed.usb.available, false);
  });

  it("includes /sys and /proc fallbacks for minimal Linux systems", () => {
    const script = buildPosixScript("linux", ["gpu", "disks", "usb", "pci", "thermal"], "/tmp/out.txt", "B");
    assert.ok(script.includes("/sys/bus/pci/devices"));
    assert.ok(script.includes("/sys/bus/usb/devices"));
    assert.ok(script.includes("/sys/block"));
    assert.ok(script.includes("/sys/class/hwmon"));
  });

  it("shares macOS SPHardwareDataType output between bios and motherboard", () => {
    const boundary = "GOSEEK_MAC";
    const script = buildPosixScript("darwin", ["bios", "motherboard"], "/tmp/out.txt", boundary);
    assert.ok(script.includes("system_profiler SPHardwareDataType -json"));

    const sample = `\n${boundary}:bios\n{"SPHardwareDataType":[{"machine_model":"Mac14,2"}]}`;
    const parsed = parsePosixOutput(sample, boundary, ["bios", "motherboard"], "darwin");
    logResult("elevated.parsePosixOutput (darwin)", parsed);
    assert.equal(parsed.bios.available, true);
    assert.equal(parsed.motherboard.available, true);
    assert.deepEqual(parsed.motherboard.data, parsed.bios.data);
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
    assert.deepEqual(parsed.cpu, {
      available: true,
      data: { brand: "Apple M2", physicalCores: "8", logicalCores: "8" }
    });
    assert.deepEqual(parsed.memory, { available: true, data: "{not-valid-json" });
    assert.equal(parsed.thermal.available, false);
    assert.equal(parsed.usb.available, false);
  });

  it("builds Windows script for all elevated sections", () => {
    const script = buildWindowsScript([...ELEVATED_SECTIONS], "C:\\temp\\all.json");
    assert.ok(script.includes("Win32_OperatingSystem"));
    assert.ok(script.includes("Win32_BIOS"));
    assert.ok(script.includes("Win32_BaseBoard"));
    assert.ok(script.includes("Win32_Processor"));
    assert.ok(script.includes("Win32_PhysicalMemory"));
    assert.ok(script.includes("Win32_VideoController"));
    assert.ok(script.includes("Win32_DiskDrive"));
    assert.ok(script.includes("Get-PnpDevice -Class USB"));
    assert.ok(script.includes("PCI*"));
    assert.ok(script.includes("MSAcpi_ThermalZoneTemperature"));
  });

  it("detects numeric permission error codes and handles null/undefined", () => {
    assert.equal(isPermissionDeniedError(null), false);
    assert.equal(isPermissionDeniedError(undefined), false);
    assert.equal(isPermissionDeniedError({ code: 126, message: "denied" }), true);
    assert.equal(isPermissionDeniedError({ code: 127, message: "missing" }), true);
    assert.equal(isPermissionDeniedError({ stderr: "user is not in the sudoers file" }), true);
    assert.equal(isPermissionDeniedError({ message: "authentication failed" }), true);
    assert.equal(isPermissionDeniedError({ message: "error 1223" }), true);
  });

  it("quotes script paths with spaces in Windows UAC elevation command", () => {
    const cmd = buildWindowsElevationCommand("C:\\Users\\John Doe\\AppData\\Local\\Temp\\collect.ps1");
    assert.ok(cmd.includes("'\"C:\\Users\\John Doe\\AppData\\Local\\Temp\\collect.ps1\"'"));
  });

  it("uses exit-0 conditionals in Linux POSIX script so missing trailing DMI files do not fail the section", () => {
    const script = buildPosixScript("linux", ["bios", "motherboard", "usb", "pci", "thermal"], "/tmp/out.txt", "B");
    assert.ok(script.includes("if [ -r /sys/class/dmi/id/$f ]; then"));
    assert.ok(!script.includes("[ -r /sys/class/dmi/id/$f ] &&"));
  });

  it("emits key=value system output and fails thermal honestly on macOS POSIX script", () => {
    const boundary = "GOSEEK_MAC_SYS";
    const script = buildPosixScript("darwin", ["system", "thermal"], "/tmp/out.txt", boundary);
    assert.ok(script.includes("productName=%s"));
    assert.ok(script.includes("productVersion=%s"));
    assert.ok(script.includes("buildVersion=%s"));
    assert.ok(script.includes("model=%s"));
    assert.ok(!script.includes('echo "thermal unavailable"'));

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
    assert.deepEqual(parsed.system, {
      available: true,
      data: {
        productName: "macOS",
        productVersion: "15.1",
        buildVersion: "24B83",
        model: "Mac14,2"
      }
    });
    assert.equal(parsed.thermal.available, false);
  });

  it("rejects with UNSUPPORTED_PLATFORM on unsupported operating systems", async () => {
    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", { value: "freebsd", configurable: true });
    try {
      await assert.rejects(
        () => collectElevatedSnapshot({ sections: ["bios"] }),
        { name: "GoSeekError", code: "UNSUPPORTED_PLATFORM" }
      );
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
    }
  });

  it("escapes paths containing both spaces and single quotes in Windows UAC command", () => {
    const cmd = buildWindowsElevationCommand("C:\\Users\\O'Brien Jr\\Temp\\collect.ps1");
    assert.ok(cmd.includes("'\"C:\\Users\\O''Brien Jr\\Temp\\collect.ps1\"'"));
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
    assert.deepEqual(parsed.bios, {
      available: true,
      data: { bios_vendor: "TestVendor", bios_version: "2.0.1" }
    });
    assert.deepEqual(parsed.thermal, {
      available: true,
      data: { x86_pkg_temp: "48000" }
    });
  });
});
