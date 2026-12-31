import dns from "node:dns/promises";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import { describe, it, afterEach, mock } from "node:test";
import assert from "node:assert/strict";

import {
  createGoSeek,
  GoSeek,
  GoSeekError,
  createGoSeekError,
  isGoSeekError,
  createGoSeekMonitor,
  getBasicNetworkInfo,
  getIpAddresses,
  lookupDns,
  getDnsRecords,
  reverseDnsLookup,
  getDnsServers,
  checkTcpConnectivity,
  checkPortAccessibility,
  checkHttpConnectivity,
  checkHttpsConnectivity,
  getPublicIp,
  getPublicNetworkInfo,
  getDefaultGateway,
  getRoutingTable,
  getDnsConfig,
  getWifiInfo,
  getLinkSpeeds,
  getNetworkAdapters,
  getActiveConnections,
  getListeningPorts,
  getFirewallRules,
  getAdvancedNetworkInfo
} from "../src/index.js";
import { createBrowserGoSeek, BrowserGoSeek } from "../src/adapters/browser.js";
import {
  collectSection,
  collectSnapshot,
  collectMetrics,
  getCapabilities,
  setCollectorDepsForTesting
} from "../src/core/collector.js";
import {
  collectElevatedSnapshot,
  setElevatedDepsForTesting
} from "../src/core/elevated.js";
import { setGoSeekDepsForTesting } from "../src/core/GoSeek.js";
import {
  resetCpuLoadSample,
  resetRateSamples,
  setNativeHelpersDepsForTesting
} from "../src/core/native/helpers.js";
import * as linux from "../src/core/native/linux.js";
import * as macos from "../src/core/native/macos.js";
import * as windows from "../src/core/native/windows.js";
import { detectRuntime } from "../src/core/runtime.js";
import { setMonitorDepsForTesting } from "../src/monitoring/monitor.js";

const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(process, "platform");
const originalVersionsDescriptor = Object.getOwnPropertyDescriptor(process, "versions");
const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const originalFetch = globalThis.fetch;
const originalDisplay = process.env.DISPLAY;
const originalWayland = process.env.WAYLAND_DISPLAY;

/** @param {string} p */
function normPath(p) {
  return String(p).replaceAll("\\", "/");
}

/** @param {NodeJS.Platform | string} platform */
function setPlatform(platform) {
  Object.defineProperty(process, "platform", {
    value: platform,
    configurable: true
  });
}

/** @param {Record<string, string | undefined>} versions */
function setVersions(versions) {
  Object.defineProperty(process, "versions", {
    value: versions,
    configurable: true
  });
}

/** @param {unknown} value */
function setNavigator(value) {
  Object.defineProperty(globalThis, "navigator", {
    value,
    configurable: true,
    writable: true
  });
}

/**
 * Configure virtual filesystem and command mocks via native helper deps.
 * @param {{
 *   files?: Record<string, string>,
 *   dirs?: Record<string, string[]>,
 *   stat?: { blocks: number, bsize: number, bfree: number, bavail: number },
 *   exec?: (cmd: string, args: string[]) => Promise<{ stdout: string, stderr?: string }> | { stdout: string, stderr?: string }
 * }} config
 */
function mockNativeFsAndExec({ files = {}, dirs = {}, stat, exec }) {
  setNativeHelpersDepsForTesting({
    readFile: /** @type {any} */ (async (filePath) => {
      const key = normPath(filePath);
      if (Object.hasOwn(files, key)) return files[key];
      const err = new Error(`ENOENT: ${key}`);
      /** @type {any} */ (err).code = "ENOENT";
      throw err;
    }),
    readdir: /** @type {any} */ (async (dirPath) => {
      const key = normPath(dirPath);
      if (Object.hasOwn(dirs, key)) return dirs[key];
      const err = new Error(`ENOENT: ${key}`);
      /** @type {any} */ (err).code = "ENOENT";
      throw err;
    }),
    statfs: /** @type {any} */ (async () => (
      stat ?? { blocks: 1000, bsize: 4096, bfree: 400, bavail: 300 }
    )),
    execFileAsync: /** @type {any} */ (async (cmd, args) => {
      if (exec) return exec(cmd, args);
      throw new Error(`Unexpected command: ${cmd} ${args.join(" ")}`);
    })
  });
}

/** @param {string} platform */
function mockOsProfile(platform) {
  if (platform === "linux") {
    mock.method(os, "platform", () => "linux");
    mock.method(os, "type", () => "Linux");
    mock.method(os, "release", () => "6.8.0-generic");
    mock.method(os, "version", () => "#1 SMP Ubuntu");
    mock.method(os, "arch", () => "x64");
    mock.method(os, "hostname", () => "linux-host");
    mock.method(os, "totalmem", () => 16 * 1024 ** 3);
    mock.method(os, "freemem", () => 8 * 1024 ** 3);
    mock.method(os, "cpus", () => [
      { model: "Intel Xeon", speed: 2800, times: { user: 100, nice: 0, sys: 20, idle: 400, irq: 0 } },
      { model: "Intel Xeon", speed: 2800, times: { user: 90, nice: 0, sys: 30, idle: 410, irq: 0 } }
    ]);
    mock.method(os, "networkInterfaces", () => ({
      lo: [
        { address: "127.0.0.1", netmask: "255.0.0.0", family: "IPv4", mac: "00:00:00:00:00:00", internal: true, cidr: "127.0.0.1/8" }
      ],
      eth0: [
        { address: "10.0.0.10", netmask: "255.255.255.0", family: "IPv4", mac: "aa:bb:cc:dd:ee:01", internal: false, cidr: "10.0.0.10/24" },
        { address: "fe80::1", netmask: "ffff:ffff:ffff:ffff::", family: "IPv6", mac: "aa:bb:cc:dd:ee:01", internal: false, scopeid: 2, cidr: "fe80::1/64" }
      ]
    }));
  } else if (platform === "darwin") {
    mock.method(os, "platform", () => "darwin");
    mock.method(os, "type", () => "Darwin");
    mock.method(os, "release", () => "24.1.0");
    mock.method(os, "version", () => "Darwin Kernel Version 24.1.0");
    mock.method(os, "arch", () => "arm64");
    mock.method(os, "hostname", () => "mac-host.local");
    mock.method(os, "totalmem", () => 32 * 1024 ** 3);
    mock.method(os, "freemem", () => 12 * 1024 ** 3);
    mock.method(os, "cpus", () => [
      { model: "Apple M3 Pro", speed: 3500, times: { user: 200, nice: 0, sys: 50, idle: 800, irq: 0 } }
    ]);
    mock.method(os, "networkInterfaces", () => ({
      lo0: [
        { address: "127.0.0.1", netmask: "255.0.0.0", family: "IPv4", mac: "00:00:00:00:00:00", internal: true, cidr: "127.0.0.1/8" }
      ],
      en0: [
        { address: "192.168.1.20", netmask: "255.255.255.0", family: "IPv4", mac: "a4:83:e7:00:11:22", internal: false, cidr: "192.168.1.20/24" },
        { address: "fe80::abcd", netmask: "ffff:ffff:ffff:ffff::", family: "IPv6", mac: "a4:83:e7:00:11:22", internal: false, scopeid: 6, cidr: "fe80::abcd/64" }
      ]
    }));
  } else if (platform === "win32") {
    mock.method(os, "platform", () => "win32");
    mock.method(os, "type", () => "Windows_NT");
    mock.method(os, "release", () => "10.0.22631");
    mock.method(os, "version", () => "Windows 11 Pro");
    mock.method(os, "arch", () => "x64");
    mock.method(os, "hostname", () => "WIN-HOST");
    mock.method(os, "totalmem", () => 64 * 1024 ** 3);
    mock.method(os, "freemem", () => 40 * 1024 ** 3);
    mock.method(os, "cpus", () => [
      { model: "AMD Ryzen 9 7950X", speed: 4500, times: { user: 300, nice: 0, sys: 40, idle: 900, irq: 5 } }
    ]);
    mock.method(os, "networkInterfaces", () => ({
      "Loopback Pseudo-Interface 1": [
        { address: "127.0.0.1", netmask: "255.0.0.0", family: "IPv4", mac: "00:00:00:00:00:00", internal: true, cidr: "127.0.0.1/8" }
      ],
      Ethernet: [
        { address: "172.16.0.42", netmask: "255.255.0.0", family: "IPv4", mac: "00:15:5d:01:02:03", internal: false, cidr: "172.16.0.42/16" }
      ],
      "Wi-Fi": [
        { address: "fe80::99", netmask: "ffff:ffff:ffff:ffff::", family: "IPv6", mac: "10:20:30:40:50:60", internal: false, scopeid: 14, cidr: "fe80::99/64" }
      ]
    }));
  }
}

afterEach(() => {
  if (originalPlatformDescriptor) {
    Object.defineProperty(process, "platform", originalPlatformDescriptor);
  }
  if (originalVersionsDescriptor) {
    Object.defineProperty(process, "versions", originalVersionsDescriptor);
  }
  if (originalNavigatorDescriptor) {
    Object.defineProperty(globalThis, "navigator", originalNavigatorDescriptor);
  } else {
    delete /** @type {Record<string, unknown>} */ (globalThis).navigator;
  }
  globalThis.fetch = originalFetch;
  if (originalDisplay === undefined) delete process.env.DISPLAY;
  else process.env.DISPLAY = originalDisplay;
  if (originalWayland === undefined) delete process.env.WAYLAND_DISPLAY;
  else process.env.WAYLAND_DISPLAY = originalWayland;
  setNativeHelpersDepsForTesting();
  setElevatedDepsForTesting();
  setCollectorDepsForTesting();
  setGoSeekDepsForTesting();
  setMonitorDepsForTesting();
  resetCpuLoadSample();
  resetRateSamples();
  mock.restoreAll();
});

// ============================================================================
// 1. Linux native provider (all 14 functions separately)
// ============================================================================
describe("Cross-OS: Linux native provider (14 functions)", () => {
  it("getSystemInfo parses /etc/os-release and falls back when missing", async () => {
    mockOsProfile("linux");
    mockNativeFsAndExec({
      files: {
        "/etc/os-release": 'PRETTY_NAME="Ubuntu 24.04.1 LTS"\nVERSION_ID="24.04"\nVERSION_CODENAME=noble\n'
      }
    });
    const sys = await linux.getSystemInfo();
    assert.equal(sys.distro, "Ubuntu 24.04.1 LTS");
    assert.equal(sys.release, "24.04");
    assert.equal(sys.codename, "noble");

    mockNativeFsAndExec({ files: {} });
    const fallback = await linux.getSystemInfo();
    assert.equal(fallback.distro, "Linux");
    assert.equal(fallback.release, "6.8.0-generic");
  });

  it("getCpuInfo parses multi-core/socket /proc/cpuinfo and falls back when missing", async () => {
    mockOsProfile("linux");
    mockNativeFsAndExec({
      files: {
        "/proc/cpuinfo": [
          "vendor_id\t: GenuineIntel",
          "model name\t: Intel(R) Core(TM) i7-13700",
          "physical id\t: 0",
          "core id\t\t: 0",
          "",
          "vendor_id\t: GenuineIntel",
          "model name\t: Intel(R) Core(TM) i7-13700",
          "physical id\t: 0",
          "core id\t\t: 1",
          "",
          "vendor_id\t: GenuineIntel",
          "physical id\t: 1",
          "core id\t\t: 0"
        ].join("\n")
      }
    });
    const cpu = await linux.getCpuInfo();
    assert.equal(cpu.manufacturer, "GenuineIntel");
    assert.equal(cpu.physicalCores, 3);
    assert.equal(cpu.processors, 2);

    mockNativeFsAndExec({ files: {} });
    const fallback = await linux.getCpuInfo();
    assert.equal(fallback.cores, 2);
  });

  it("getMemoryInfo parses /proc/meminfo and falls back when missing", async () => {
    mockOsProfile("linux");
    mockNativeFsAndExec({
      files: {
        "/proc/meminfo": [
          "MemTotal:       16384000 kB",
          "MemFree:         4096000 kB",
          "MemAvailable:    8192000 kB",
          "Buffers:          512000 kB",
          "Cached:          1024000 kB",
          "Active:          6000000 kB",
          "SwapTotal:       2097152 kB",
          "SwapFree:        1048576 kB"
        ].join("\n")
      }
    });
    const mem = await linux.getMemoryInfo();
    assert.equal(mem.total, 16384000 * 1024);
    assert.equal(mem.free, 4096000 * 1024);
    assert.equal(mem.used, (16384000 - 4096000) * 1024);
    assert.equal(mem.available, 8192000 * 1024);
    assert.equal(mem.buffcache, (512000 + 1024000) * 1024);
    assert.equal(mem.swaptotal, 2097152 * 1024);
    assert.equal(mem.swapused, 1048576 * 1024);

    mockNativeFsAndExec({ files: {} });
    const fallback = await linux.getMemoryInfo();
    assert.equal(fallback.total, 16 * 1024 ** 3);
  });

  it("getMotherboardInfo reads /sys/class/dmi/id/board_*", async () => {
    mockNativeFsAndExec({
      files: {
        "/sys/class/dmi/id/board_vendor": "ASUSTeK\n",
        "/sys/class/dmi/id/board_name": "PRIME Z790\n",
        "/sys/class/dmi/id/board_version": "Rev 1.0\n",
        "/sys/class/dmi/id/board_serial": "MB12345\n",
        "/sys/class/dmi/id/board_asset_tag": "TAG-1\n"
      }
    });
    assert.deepEqual(await linux.getMotherboardInfo(), {
      manufacturer: "ASUSTeK",
      model: "PRIME Z790",
      version: "Rev 1.0",
      serial: "MB12345",
      assetTag: "TAG-1"
    });
  });

  it("getBiosInfo reads /sys/class/dmi/id/bios_*", async () => {
    mockNativeFsAndExec({
      files: {
        "/sys/class/dmi/id/bios_vendor": "American Megatrends\n",
        "/sys/class/dmi/id/bios_version": "1603\n",
        "/sys/class/dmi/id/bios_date": "01/15/2025\n",
        "/sys/class/dmi/id/bios_release": "5.27\n"
      }
    });
    assert.deepEqual(await linux.getBiosInfo(), {
      vendor: "American Megatrends",
      version: "1603",
      releaseDate: "01/15/2025",
      revision: "5.27",
      serial: ""
    });
  });

  it("getPciDevices uses lspci -mm and falls back to /sys/bus/pci/devices", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: '00:02.0 "VGA compatible controller" "Intel Corporation" "UHD Graphics 770"\n'
      })
    });
    assert.deepEqual(await linux.getPciDevices(), [
      { bus: "00:02.0", type: "VGA compatible controller", vendor: "Intel Corporation", model: "UHD Graphics 770" }
    ]);

    mockNativeFsAndExec({
      dirs: { "/sys/bus/pci/devices": ["0000:01:00.0"] },
      files: {
        "/sys/bus/pci/devices/0000:01:00.0/vendor": "0x10de\n",
        "/sys/bus/pci/devices/0000:01:00.0/device": "0x2684\n",
        "/sys/bus/pci/devices/0000:01:00.0/class": "0x030000\n"
      }
    });
    assert.deepEqual(await linux.getPciDevices(), [
      { bus: "0000:01:00.0", vendor: "0x10de", deviceId: "0x2684", type: "0x030000" }
    ]);
  });

  it("getGpuInfo filters VGA/3D/Display from lspci and 0x03* from sysfs fallback", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: [
          '00:00.0 "Host bridge" "Intel" "Bridge"',
          '01:00.0 "3D controller" "NVIDIA" "H100"'
        ].join("\n")
      })
    });
    assert.deepEqual(await linux.getGpuInfo(), {
      controllers: [{ vendor: "NVIDIA", model: "H100", bus: "01:00.0", vram: null, vramDynamic: false }],
      displays: []
    });

    mockNativeFsAndExec({
      dirs: { "/sys/bus/pci/devices": ["0000:00:02.0", "0000:00:1f.0"] },
      files: {
        "/sys/bus/pci/devices/0000:00:02.0/vendor": "0x8086\n",
        "/sys/bus/pci/devices/0000:00:02.0/device": "0x4680\n",
        "/sys/bus/pci/devices/0000:00:02.0/class": "0x030000\n",
        "/sys/bus/pci/devices/0000:00:1f.0/vendor": "0x8086\n",
        "/sys/bus/pci/devices/0000:00:1f.0/device": "0x7a00\n",
        "/sys/bus/pci/devices/0000:00:1f.0/class": "0x060100\n"
      }
    });
    assert.deepEqual(await linux.getGpuInfo(), {
      controllers: [{ vendor: "0x8086", model: "0x4680", bus: "0000:00:02.0", vram: null, vramDynamic: false }],
      displays: []
    });
  });

  it("getDiskInfo uses lsblk -J, falls back to /sys/block skipping loop/ram, and reads statfs", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          blockdevices: [
            { name: "nvme0n1", size: 512000000000, model: "Samsung 990", serial: "S123", type: "disk", tran: "nvme" },
            { name: "nvme0n1p1", size: 512000000, type: "part" }
          ]
        })
      }),
      stat: { blocks: 1000, bsize: 4096, bfree: 250, bavail: 200 }
    });
    const disks = await linux.getDiskInfo();
    assert.deepEqual(disks.layout, [
      { device: "/dev/nvme0n1", name: "Samsung 990", serialNum: "S123", size: 512000000000, interfaceType: "nvme", type: "disk" }
    ]);
    assert.equal(disks.filesystems[0].size, 4096000);
    assert.equal(disks.filesystems[0].use, 75);

    mockNativeFsAndExec({
      dirs: { "/sys/block": ["loop0", "ram0", "sda"] },
      files: {
        "/sys/block/sda/size": "2048\n",
        "/sys/block/sda/queue/rotational": "0\n",
        "/sys/block/sda/device/model": "Test SSD\n"
      }
    });
    const fallback = await linux.getDiskInfo();
    assert.deepEqual(fallback.layout, [
      { device: "/dev/sda", name: "Test SSD", size: 2048 * 512, type: "SSD" }
    ]);
  });

  it("getNetworkInfo returns Linux interfaces", async () => {
    mockOsProfile("linux");
    const nets = await linux.getNetworkInfo();
    assert.equal(nets.length, 2);
    assert.equal(nets[1].iface, "eth0");
    assert.equal(nets[1].ip4, "10.0.0.10");
  });

  it("getUsbDevices uses lsusb and falls back to /sys/bus/usb/devices", async () => {
    mockNativeFsAndExec({
      exec: async () => ({ stdout: "Bus 001 Device 002: ID 046d:c52b Logitech Receiver\n" })
    });
    assert.deepEqual(await linux.getUsbDevices(), [
      { bus: 1, deviceId: 2, id: "046d:c52b", name: "Logitech Receiver" }
    ]);

    mockNativeFsAndExec({
      dirs: { "/sys/bus/usb/devices": ["1-1", "usb1"] },
      files: {
        "/sys/bus/usb/devices/1-1/idVendor": "046d\n",
        "/sys/bus/usb/devices/1-1/idProduct": "c52b\n",
        "/sys/bus/usb/devices/1-1/manufacturer": "Logitech\n",
        "/sys/bus/usb/devices/1-1/product": "Receiver\n"
      }
    });
    assert.deepEqual(await linux.getUsbDevices(), [
      { id: "046d:c52b", manufacturer: "Logitech", vendor: "Logitech", name: "Receiver" }
    ]);
  });

  it("getInstalledSoftware parses dpkg status and throws when missing", async () => {
    mockNativeFsAndExec({
      files: {
        "/var/lib/dpkg/status": "Package: git\nStatus: install ok installed\nArchitecture: amd64\nVersion: 2.43.0\n"
      }
    });
    assert.deepEqual(await linux.getInstalledSoftware(), [
      { name: "git", version: "2.43.0", arch: "amd64" }
    ]);

    mockNativeFsAndExec({ files: {} });
    await assert.rejects(() => linux.getInstalledSoftware(), /dpkg/);
  });

  it("getCpuTemperature reads thermal_zone, falls back to hwmon, and throws when absent", async () => {
    mockNativeFsAndExec({
      dirs: { "/sys/class/thermal": ["thermal_zone0", "cooling_device0"] },
      files: { "/sys/class/thermal/thermal_zone0/temp": "54321\n" }
    });
    assert.deepEqual(await linux.getCpuTemperature(), {
      main: 54.32,
      cores: [54.32],
      max: 54.32
    });

    mockNativeFsAndExec({
      dirs: {
        "/sys/class/thermal": [],
        "/sys/class/hwmon": ["hwmon0"],
        "/sys/class/hwmon/hwmon0": ["temp1_input", "temp1_label"]
      },
      files: { "/sys/class/hwmon/hwmon0/temp1_input": "48000\n" }
    });
    assert.deepEqual(await linux.getCpuTemperature(), {
      main: 48,
      cores: [48],
      max: 48
    });

    mockNativeFsAndExec({ dirs: { "/sys/class/thermal": [], "/sys/class/hwmon": [] } });
    await assert.rejects(() => linux.getCpuTemperature(), /No readable thermal sensors/);
  });

  it("getDiskIO sums whole-disk /proc/diskstats rows and skips partitions", async () => {
    mockNativeFsAndExec({
      files: {
        "/proc/diskstats": [
          "   8       0 sda 100 0 0 0 50 0 0 0 0 0 0",
          "   8       1 sda1 999 0 0 0 999 0 0 0 0 0 0",
          " 259       0 nvme0n1 200 0 0 0 150 0 0 0 0 0 0",
          " 252       0 vda 20 0 0 0 10 0 0 0 0 0 0"
        ].join("\n")
      }
    });
    assert.deepEqual(await linux.getDiskIO(), { rIO: 320, wIO: 210, tIO: 530, rIO_sec: null, wIO_sec: null });

    mockNativeFsAndExec({ files: {} });
    await assert.rejects(() => linux.getDiskIO(), /\/proc\/diskstats/);
  });

  it("getNetworkStats parses /proc/net/dev and throws when missing", async () => {
    mockNativeFsAndExec({
      files: {
        "/proc/net/dev": [
          "Inter-|   Receive                                                |  Transmit",
          " face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed",
          "  eth0: 12345 100 0 0 0 0 0 0 67890 80 0 0 0 0 0 0"
        ].join("\n")
      }
    });
    assert.deepEqual(await linux.getNetworkStats(), [
      { iface: "eth0", rx_bytes: 12345, tx_bytes: 67890, rx_sec: null, tx_sec: null }
    ]);

    mockNativeFsAndExec({ files: {} });
    await assert.rejects(() => linux.getNetworkStats(), /\/proc\/net\/dev/);
  });
});

// ============================================================================
// 2. macOS native provider (all 14 functions separately)
// ============================================================================
describe("Cross-OS: macOS native provider (14 functions)", () => {
  it("getSystemInfo parses sw_vers and falls back on error", async () => {
    mockOsProfile("darwin");
    mockNativeFsAndExec({
      exec: async (_cmd, args) => {
        if (args[0] === "-productName") return { stdout: "macOS\n" };
        if (args[0] === "-productVersion") return { stdout: "15.2\n" };
        return { stdout: "24C101\n" };
      }
    });
    const sys = await macos.getSystemInfo();
    assert.equal(sys.distro, "macOS");
    assert.equal(sys.release, "15.2");
    assert.equal(sys.build, "24C101");

    mockNativeFsAndExec({ exec: async () => { throw new Error("fail"); } });
    const fb = await macos.getSystemInfo();
    assert.equal(fb.distro, "macOS");
    assert.equal(fb.release, "24.1.0");
  });

  it("getCpuInfo parses sysctl and falls back on error", async () => {
    mockOsProfile("darwin");
    mockNativeFsAndExec({
      exec: async (_cmd, args) => ({
        stdout: args[1] === "machdep.cpu.brand_string" ? "Apple M3 Max\n" : "16\n"
      })
    });
    const cpu = await macos.getCpuInfo();
    assert.equal(cpu.brand, "Apple M3 Max");
    assert.equal(cpu.physicalCores, 16);

    mockNativeFsAndExec({ exec: async () => { throw new Error("fail"); } });
    const fb = await macos.getCpuInfo();
    assert.equal(fb.brand, "Apple M3 Pro");
  });

  it("getMemoryInfo returns OS memory metrics", async () => {
    mockOsProfile("darwin");
    const mem = await macos.getMemoryInfo();
    assert.equal(mem.total, 32 * 1024 ** 3);
    assert.equal(mem.free, 12 * 1024 ** 3);
  });

  it("getMotherboardInfo parses SPHardwareDataType", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          SPHardwareDataType: [{ machine_model: "Mac15,6", machine_name: "MacBook Pro", serial_number: "C02XYZ" }]
        })
      })
    });
    assert.deepEqual(await macos.getMotherboardInfo(), {
      manufacturer: "Apple",
      model: "Mac15,6",
      version: "MacBook Pro",
      serial: "C02XYZ",
      assetTag: ""
    });
  });

  it("getBiosInfo handles boot_rom_version and system_firmware_version", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({ SPHardwareDataType: [{ boot_rom_version: "10151.1.1", serial_number: "S1" }] })
      })
    });
    assert.deepEqual(await macos.getBiosInfo(), {
      vendor: "Apple",
      version: "10151.1.1",
      releaseDate: "",
      serial: "S1"
    });

    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({ SPHardwareDataType: [{ system_firmware_version: "11881.41.5", serial_number: "S2" }] })
      })
    });
    assert.equal((await macos.getBiosInfo()).version, "11881.41.5");
  });

  it("getGpuInfo parses controllers and displays from SPDisplaysDataType", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          SPDisplaysDataType: [{
            spdisplays_vendor: "Apple",
            sppci_model: "Apple M3 Pro",
            spdisplays_ndrvs: [{ _name: "Color LCD", spdisplays_main: "spdisplays_yes" }]
          }]
        })
      })
    });
    assert.deepEqual(await macos.getGpuInfo(), {
      controllers: [{ vendor: "Apple", model: "Apple M3 Pro", vram: null, vramDynamic: false }],
      displays: [{ model: "Color LCD", main: true }]
    });
  });

  it("getDiskInfo parses SPStorageDataType, handles fallback, and reports apfs root", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          SPStorageDataType: [{
            bsd_name: "disk3s1",
            _name: "Macintosh HD",
            size_in_bytes: 1000000000000,
            physical_drive: { medium_type: "ssd" }
          }]
        })
      }),
      stat: { blocks: 1000, bsize: 4096, bfree: 500, bavail: 400 }
    });
    const disks = await macos.getDiskInfo();
    assert.deepEqual(disks.layout, [
      { device: "disk3s1", name: "Macintosh HD", size: 1000000000000, type: "ssd" }
    ]);
    assert.equal(disks.filesystems[0].type, "apfs");

    mockNativeFsAndExec({ exec: async () => { throw new Error("fail"); } });
    const fb = await macos.getDiskInfo();
    assert.deepEqual(fb.layout, []);
    assert.equal(fb.filesystems[0].type, "apfs");
  });

  it("getNetworkInfo returns macOS interfaces", async () => {
    mockOsProfile("darwin");
    const nets = await macos.getNetworkInfo();
    assert.equal(nets[1].iface, "en0");
    assert.equal(nets[1].ip4, "192.168.1.20");
  });

  it("getUsbDevices parses SPUSBDataType", async () => {
    mockNativeFsAndExec({
      exec: async () => ({ stdout: JSON.stringify({ SPUSBDataType: [{ _name: "USB3.1 Bus" }] }) })
    });
    assert.deepEqual(await macos.getUsbDevices(), [{ _name: "USB3.1 Bus" }]);
  });

  it("getPciDevices parses SPPCIDataType", async () => {
    mockNativeFsAndExec({
      exec: async () => ({ stdout: JSON.stringify({ SPPCIDataType: [{ _name: "pci-bridge" }] }) })
    });
    assert.deepEqual(await macos.getPciDevices(), [{ _name: "pci-bridge" }]);
  });

  it("getInstalledSoftware parses SPApplicationsDataType", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          SPApplicationsDataType: [{ _name: "Xcode", version: "16.1", path: "/Applications/Xcode.app" }]
        })
      })
    });
    assert.deepEqual(await macos.getInstalledSoftware(), [
      { name: "Xcode", version: "16.1", path: "/Applications/Xcode.app" }
    ]);
  });

  it("getCpuTemperature rejects honestly on macOS", async () => {
    await assert.rejects(() => macos.getCpuTemperature(), /privileged sensors/);
  });

  it("getDiskIO rejects honestly on macOS", async () => {
    await assert.rejects(() => macos.getDiskIO(), /macOS tooling/);
  });

  it("getNetworkStats runs netstat -ibn and parses 10-col & 11-col rows", async () => {
    mockNativeFsAndExec({
      exec: async (cmd, args) => {
        assert.equal(cmd, "netstat");
        assert.deepEqual(args, ["-ibn"]);
        return {
          stdout: [
            "Name  Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll",
            "lo0   16384 <Link#1>                         100     0     111111      100     0     222222     0",
            "en0   1500  <Link#4>      a4:83:e7:00:11:22  500     0     333333      400     0     444444     0"
          ].join("\n")
        };
      }
    });
    assert.deepEqual(await macos.getNetworkStats(), [
      { iface: "lo0", rx_bytes: 111111, tx_bytes: 222222, rx_sec: null, tx_sec: null },
      { iface: "en0", rx_bytes: 333333, tx_bytes: 444444, rx_sec: null, tx_sec: null }
    ]);
  });
});

// ============================================================================
// 3. Windows native provider (all 14 functions separately)
// ============================================================================
describe("Cross-OS: Windows native provider (14 functions)", () => {
  it("getSystemInfo parses Win32_OperatingSystem and falls back on error", async () => {
    mockOsProfile("win32");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          Caption: "Microsoft Windows 11 Pro ",
          Version: "10.0.22631",
          BuildNumber: "22631",
          SerialNumber: "WIN-SN"
        })
      })
    });
    const sys = await windows.getSystemInfo();
    assert.equal(sys.distro, "Microsoft Windows 11 Pro");
    assert.equal(sys.build, "22631");
    assert.equal(sys.serial, "WIN-SN");

    mockNativeFsAndExec({ exec: async () => { throw new Error("ps failed"); } });
    const fb = await windows.getSystemInfo();
    assert.equal(fb.distro, "Windows_NT");
  });

  it("getCpuInfo handles single-object, multi-socket array, and fallback", async () => {
    mockOsProfile("win32");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          Manufacturer: "AuthenticAMD",
          Name: "AMD Ryzen 9 7950X",
          NumberOfCores: 16,
          NumberOfLogicalProcessors: 32,
          MaxClockSpeed: 5700,
          CurrentClockSpeed: 4500,
          SocketDesignation: "AM5"
        })
      })
    });
    const single = await windows.getCpuInfo();
    assert.equal(single.physicalCores, 16);
    assert.equal(single.cores, 32);
    assert.equal(single.processors, 1);

    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify([
          { Manufacturer: "Intel", Name: "Xeon", NumberOfCores: 8, NumberOfLogicalProcessors: 16, MaxClockSpeed: 3600, CurrentClockSpeed: 3000 },
          { Manufacturer: "Intel", Name: "Xeon", NumberOfCores: 8, NumberOfLogicalProcessors: 16, MaxClockSpeed: 3600, CurrentClockSpeed: 3000 }
        ])
      })
    });
    const dual = await windows.getCpuInfo();
    assert.equal(dual.physicalCores, 16);
    assert.equal(dual.cores, 32);
    assert.equal(dual.processors, 2);

    mockNativeFsAndExec({ exec: async () => { throw new Error("fail"); } });
    const fb = await windows.getCpuInfo();
    assert.equal(fb.brand, "AMD Ryzen 9 7950X");
  });

  it("getMemoryInfo returns OS memory metrics", async () => {
    mockOsProfile("win32");
    const mem = await windows.getMemoryInfo();
    assert.equal(mem.total, 64 * 1024 ** 3);
    assert.equal(mem.free, 40 * 1024 ** 3);
  });

  it("getMotherboardInfo parses Win32_BaseBoard", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({ Manufacturer: "MSI", Product: "PRO B650", Version: "1.0", SerialNumber: "SN-MB" })
      })
    });
    assert.deepEqual(await windows.getMotherboardInfo(), {
      manufacturer: "MSI",
      model: "PRO B650",
      version: "1.0",
      serial: "SN-MB",
      assetTag: ""
    });
  });

  it("getBiosInfo parses Win32_BIOS", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({ Manufacturer: "AMI", SMBIOSBIOSVersion: "2.10", ReleaseDate: "2024-11-01", SerialNumber: "SN-BIOS" })
      })
    });
    assert.deepEqual(await windows.getBiosInfo(), {
      vendor: "AMI",
      version: "2.10",
      releaseDate: "2024-11-01",
      serial: "SN-BIOS"
    });
  });

  it("getGpuInfo converts AdapterRAM to MiB and extracts displays", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          Name: "NVIDIA RTX 4090",
          AdapterCompatibility: "NVIDIA",
          DriverVersion: "560.70",
          AdapterRAM: 4 * 1024 * 1024 * 1024,
          CurrentHorizontalResolution: 3840,
          CurrentVerticalResolution: 2160,
          CurrentRefreshRate: 144
        })
      })
    });
    assert.deepEqual(await windows.getGpuInfo(), {
      controllers: [{
        vendor: "NVIDIA",
        model: "NVIDIA RTX 4090",
        name: "NVIDIA RTX 4090",
        driverVersion: "560.70",
        vram: 4096,
        vramDynamic: false
      }],
      displays: [{
        main: true,
        model: "NVIDIA RTX 4090",
        currentResX: 3840,
        currentResY: 2160,
        currentRefreshRate: 144
      }]
    });
  });

  it("getDiskInfo combines Win32_DiskDrive and Win32_LogicalDisk", async () => {
    mockNativeFsAndExec({
      exec: async (_cmd, args) => {
        const script = args[3] ?? "";
        if (script.includes("Win32_DiskDrive")) {
          return {
            stdout: JSON.stringify({
              DeviceID: "\\\\.\\PHYSICALDRIVE0",
              Model: "WD Black SN850X",
              Manufacturer: "WD",
              SerialNumber: " WD123 ",
              Size: 2000000000000,
              InterfaceType: "SCSI",
              MediaType: "Fixed hard disk media"
            })
          };
        }
        return {
          stdout: JSON.stringify({ DeviceID: "C:", FileSystem: "NTFS", Size: 1000, FreeSpace: 250 })
        };
      }
    });
    const disks = await windows.getDiskInfo();
    assert.equal(disks.layout[0].serialNum, "WD123");
    assert.equal(disks.filesystems[0].use, 75);
    assert.equal(disks.filesystems[0].type, "NTFS");
  });

  it("getNetworkInfo returns Windows interfaces", async () => {
    mockOsProfile("win32");
    const nets = await windows.getNetworkInfo();
    assert.equal(nets.some((n) => n.iface === "Ethernet" && n.ip4 === "172.16.0.42"), true);
    assert.equal(nets.some((n) => n.iface === "Wi-Fi" && n.ip6 === "fe80::99"), true);
  });

  it("getUsbDevices parses Get-PnpDevice -Class USB", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({ FriendlyName: "USB Root Hub", Manufacturer: "Microsoft", InstanceId: "USB\\ROOT_HUB30" })
      })
    });
    assert.deepEqual(await windows.getUsbDevices(), [
      { name: "USB Root Hub", manufacturer: "Microsoft", vendor: "Microsoft", id: "USB\\ROOT_HUB30", type: "usb" }
    ]);
  });

  it("getPciDevices parses PCI PnP devices", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({ FriendlyName: "NVMe Controller", Class: "SCSIAdapter", Manufacturer: "Standard", InstanceId: "PCI\\VEN_15B7" })
      })
    });
    assert.deepEqual(await windows.getPciDevices(), [
      { model: "NVMe Controller", type: "SCSIAdapter", vendor: "Standard", bus: "PCI\\VEN_15B7" }
    ]);
  });

  it("getInstalledSoftware parses Uninstall registry results", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({ DisplayName: "Node.js", DisplayVersion: "22.12.0", Publisher: "Node.js Foundation", InstallDate: "20250101" })
      })
    });
    assert.deepEqual(await windows.getInstalledSoftware(), [
      { name: "Node.js", version: "22.12.0", publisher: "Node.js Foundation", installDate: "20250101" }
    ]);
  });

  it("getCpuTemperature converts tenths-Kelvin to Celsius and errors when empty", async () => {
    mockNativeFsAndExec({
      exec: async () => ({ stdout: JSON.stringify([{ CurrentTemperature: 3182 }, { CurrentTemperature: 3282 }]) })
    });
    assert.deepEqual(await windows.getCpuTemperature(), {
      main: 45.05,
      cores: [45.05, 55.05],
      max: 55.05
    });

    mockNativeFsAndExec({ exec: async () => ({ stdout: "" }) });
    await assert.rejects(() => windows.getCpuTemperature(), /Thermal sensors unavailable/);
  });

  it("getDiskIO parses Win32_PerfFormattedData_PerfDisk_PhysicalDisk", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          DiskReadsPersec: 12,
          DiskWritesPersec: 34,
          DiskReadBytesPersec: 1024,
          DiskWriteBytesPersec: 2048
        })
      })
    });
    assert.deepEqual(await windows.getDiskIO(), {
      rIO: 12,
      wIO: 34,
      rIO_sec: 12,
      wIO_sec: 34,
      rWaitPercent: 0,
      wWaitPercent: 0,
      readBytesPerSec: 1024,
      writeBytesPerSec: 2048
    });
  });

  it("getNetworkStats parses Get-NetAdapterStatistics", async () => {
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify([{ Name: "Ethernet", ReceivedBytes: 5000, SentBytes: 2500 }])
      })
    });
    assert.deepEqual(await windows.getNetworkStats(), [
      { iface: "Ethernet", rx_bytes: 5000, tx_bytes: 2500, rx_sec: null, tx_sec: null }
    ]);
  });
});

// ============================================================================
// 4. Advanced network functions (all 10 across linux, darwin, win32, freebsd)
// ============================================================================
describe("Cross-OS: Advanced network functions (linux, darwin, win32, freebsd)", () => {
  it("getDefaultGateway works on linux (+fallback), darwin, win32, and throws on freebsd", async () => {
    setPlatform("linux");
    mockNativeFsAndExec({ exec: async () => ({ stdout: "default via 10.0.0.1 dev eth0 metric 100\n" }) });
    assert.deepEqual(await getDefaultGateway(), { gateway: "10.0.0.1", interface: "eth0", metric: 100 });

    mockNativeFsAndExec({
      files: {
        "/proc/net/route": "Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\neth0\t00000000\t0101A8C0\t0003\t0\t0\t50\t00000000"
      }
    });
    assert.deepEqual(await getDefaultGateway(), { gateway: "192.168.1.1", interface: "eth0", metric: 50 });

    setPlatform("darwin");
    mockNativeFsAndExec({ exec: async () => ({ stdout: "  gateway: 192.168.0.1\n  interface: en0\n" }) });
    assert.deepEqual(await getDefaultGateway(), { gateway: "192.168.0.1", interface: "en0", metric: null });

    setPlatform("win32");
    mockNativeFsAndExec({ exec: async () => ({ stdout: JSON.stringify({ NextHop: "172.16.0.1", InterfaceAlias: "Ethernet", RouteMetric: 25 }) }) });
    assert.deepEqual(await getDefaultGateway(), { gateway: "172.16.0.1", interface: "Ethernet", metric: 25 });

    setPlatform("freebsd");
    await assert.rejects(() => getDefaultGateway(), { code: "UNSUPPORTED_PLATFORM" });
  });

  it("getRoutingTable works on linux (+fallback), darwin, win32, and throws on freebsd", async () => {
    setPlatform("linux");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify([{ dst: "default", gateway: "10.0.0.1", dev: "eth0", protocol: "dhcp", metric: 100 }])
      })
    });
    const lr = await getRoutingTable();
    assert.equal(lr[0].isDefault, true);
    assert.equal(lr[0].gateway, "10.0.0.1");

    mockNativeFsAndExec({
      files: {
        "/proc/net/route": "Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\neth0\t00000000\t0101A8C0\t0003\t0\t0\t10\t00000000"
      }
    });
    assert.equal((await getRoutingTable())[0].gateway, "192.168.1.1");

    setPlatform("darwin");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: "Routing tables\nInternet:\nDestination Gateway Flags Netif\ndefault 192.168.0.1 UGScg en0\n"
      })
    });
    assert.deepEqual(await getRoutingTable(), [
      { destination: "default", gateway: "192.168.0.1", flags: "UGScg", interface: "en0", isDefault: true }
    ]);

    setPlatform("win32");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({ DestinationPrefix: "0.0.0.0/0", NextHop: "172.16.0.1", InterfaceAlias: "Ethernet", RouteMetric: 25 })
      })
    });
    assert.deepEqual(await getRoutingTable(), [
      { destination: "0.0.0.0/0", gateway: "172.16.0.1", interface: "Ethernet", metric: 25, isDefault: true }
    ]);

    setPlatform("freebsd");
    await assert.rejects(() => getRoutingTable(), { code: "UNSUPPORTED_PLATFORM" });
  });

  it("getDnsConfig works across linux, darwin, win32, and freebsd", async () => {
    mock.method(dns, "getServers", () => []);
    setPlatform("linux");
    mockNativeFsAndExec({ files: { "/etc/resolv.conf": "nameserver 1.1.1.1\nsearch corp.local\n" } });
    assert.deepEqual(await getDnsConfig(), { servers: ["1.1.1.1"], searchDomains: ["corp.local"] });

    mock.restoreAll();
    mock.method(dns, "getServers", () => ["8.8.8.8"]);
    setPlatform("darwin");
    mockNativeFsAndExec({ files: { "/etc/resolv.conf": "search apple.local\n" } });
    assert.deepEqual(await getDnsConfig(), { servers: ["8.8.8.8"], searchDomains: ["apple.local"] });

    setPlatform("win32");
    mockNativeFsAndExec({
      exec: async () => ({ stdout: JSON.stringify([{ ConnectionSpecificSuffix: "corp.win" }]) })
    });
    assert.deepEqual(await getDnsConfig(), { servers: ["8.8.8.8"], searchDomains: ["corp.win"] });

    setPlatform("freebsd");
    assert.deepEqual(await getDnsConfig(), { servers: ["8.8.8.8"], searchDomains: [] });
  });

  it("getWifiInfo works across linux (+fallback), darwin (conn/disconn), win32, and freebsd", async () => {
    setPlatform("linux");
    mockNativeFsAndExec({ exec: async () => ({ stdout: "yes:Corp\\:Net:80:400 Mbit/s:wlan0\n" }) });
    assert.deepEqual(await getWifiInfo(), {
      connected: true,
      interface: "wlan0",
      ssid: "Corp:Net",
      signalStrength: 80,
      linkSpeedMbps: 400
    });

    mockNativeFsAndExec({
      files: {
        "/proc/net/wireless": "Inter-| sta-|   Quality\n face | tus | link level\n wlan0: 0000   65.  -45."
      }
    });
    const linuxFb = await getWifiInfo();
    assert.equal(linuxFb.connected, true);
    assert.equal(linuxFb.interface, "wlan0");
    assert.equal(linuxFb.signalStrength, -45);

    mockNativeFsAndExec({ files: {} });
    assert.equal((await getWifiInfo()).connected, false);

    setPlatform("darwin");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          SPAirPortDataType: [{
            spairport_airport_interfaces: [{
              _name: "en0",
              spairport_current_network_information: { _name: "MacWiFi", spairport_signal_noise: "-52 dBm / -90 dBm", spairport_network_rate: 866 }
            }]
          }]
        })
      })
    });
    assert.deepEqual(await getWifiInfo(), {
      connected: true,
      interface: "en0",
      ssid: "MacWiFi",
      signalStrength: -52,
      linkSpeedMbps: 866
    });

    mockNativeFsAndExec({ exec: async () => ({ stdout: JSON.stringify({ SPAirPortDataType: [] }) }) });
    assert.equal((await getWifiInfo()).connected, false);

    setPlatform("win32");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: "Name : Wi-Fi\nState : connected\nSSID : WinNet\nSignal : 90%\nReceive rate (Mbps) : 866.7\n"
      })
    });
    assert.equal((await getWifiInfo()).ssid, "WinNet");

    setPlatform("freebsd");
    assert.equal((await getWifiInfo()).connected, false);
  });

  it("getLinkSpeeds works across linux, darwin, win32, and freebsd", async () => {
    setPlatform("linux");
    mockNativeFsAndExec({
      dirs: { "/sys/class/net": ["lo", "eth0", "wlan0"], "/sys/class/net/wlan0/wireless": [] },
      files: {
        "/sys/class/net/lo/operstate": "unknown\n",
        "/sys/class/net/eth0/speed": "1000\n",
        "/sys/class/net/eth0/operstate": "up\n",
        "/sys/class/net/wlan0/operstate": "up\n"
      }
    });
    const ls = await getLinkSpeeds();
    assert.deepEqual(ls.find((i) => i.interface === "eth0"), { interface: "eth0", type: "ethernet", status: "up", linkSpeedMbps: 1000 });
    assert.equal(ls.find((i) => i.interface === "wlan0")?.type, "wifi");
    assert.equal(ls.find((i) => i.interface === "lo")?.type, "loopback");

    setPlatform("darwin");
    mockNativeFsAndExec({
      exec: async () => ({ stdout: "en0: flags=8863 mtu 1500\n\tmedia: autoselect (1000baseT)\n\tstatus: active\n" })
    });
    assert.deepEqual(await getLinkSpeeds(), [
      { interface: "en0", type: "ethernet", status: "up", linkSpeedMbps: 1000 }
    ]);

    setPlatform("win32");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify([
          { Name: "Ethernet", Status: "Up", LinkSpeed: "2.5 Gbps", MediaType: "802.3" },
          { Name: "Wi-Fi", Status: "Up", LinkSpeed: "866.7 Mbps", MediaType: "Native 802.11" }
        ])
      })
    });
    assert.deepEqual(await getLinkSpeeds(), [
      { interface: "Ethernet", type: "ethernet", status: "up", linkSpeedMbps: 2500 },
      { interface: "Wi-Fi", type: "wifi", status: "up", linkSpeedMbps: 866.7 }
    ]);

    setPlatform("freebsd");
    assert.deepEqual(await getLinkSpeeds(), []);
  });

  it("getNetworkAdapters works across linux, darwin, win32, and freebsd", async () => {
    setPlatform("linux");
    mockNativeFsAndExec({
      dirs: { "/sys/class/net": ["eth0"] },
      files: {
        "/sys/class/net/eth0/device/uevent": "DRIVER=e1000e\n",
        "/sys/class/net/eth0/device/vendor": "0x8086\n",
        "/sys/class/net/eth0/device/device": "0x15b7\n",
        "/sys/class/net/eth0/address": "aa:bb:cc:dd:ee:01\n",
        "/sys/class/net/eth0/speed": "1000\n"
      }
    });
    assert.deepEqual(await getNetworkAdapters(), [
      { interface: "eth0", mac: "aa:bb:cc:dd:ee:01", manufacturer: "0x8086", deviceId: "0x15b7", driver: "e1000e", linkSpeedMbps: 1000 }
    ]);

    setPlatform("darwin");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          SPNetworkDataType: [{ _name: "Wi-Fi", interface: "en0", type: "AirPort", hardware: "AirPort", Ethernet: { "MAC Address": "a4:83:e7:00:11:22" } }]
        })
      })
    });
    assert.deepEqual(await getNetworkAdapters(), [
      { interface: "en0", description: "Wi-Fi", type: "AirPort", mac: "a4:83:e7:00:11:22", manufacturer: "AirPort", driver: null }
    ]);

    setPlatform("win32");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({
          Name: "Ethernet",
          InterfaceDescription: "Intel I225-V",
          MacAddress: "00-15-5D-01-02-03",
          DriverProvider: "Intel",
          DriverDescription: "Intel Ethernet",
          DriverVersion: "1.1.4.42",
          Status: "Up",
          LinkSpeed: "1 Gbps"
        })
      })
    });
    assert.equal((await getNetworkAdapters())[0].driver, "Intel Ethernet");

    setPlatform("freebsd");
    assert.deepEqual(await getNetworkAdapters(), []);
  });

  it("getActiveConnections works across linux, darwin, win32, and freebsd", async () => {
    setPlatform("linux");
    mockNativeFsAndExec({ exec: async () => ({ stdout: "tcp ESTAB 0 0 10.0.0.5:50000 1.1.1.1:443\n" }) });
    assert.equal((await getActiveConnections())[0].remotePort, 443);

    setPlatform("darwin");
    mockNativeFsAndExec({ exec: async () => ({ stdout: "tcp4 0 0 192.168.1.5.54321 1.1.1.1.443 ESTABLISHED\n" }) });
    assert.equal((await getActiveConnections())[0].state, "ESTABLISHED");

    setPlatform("win32");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify({ State: "Established", LocalAddress: "172.16.0.42", LocalPort: 5000, RemoteAddress: "1.1.1.1", RemotePort: 443 })
      })
    });
    assert.equal((await getActiveConnections())[0].state, "ESTABLISHED");

    setPlatform("freebsd");
    assert.deepEqual(await getActiveConnections(), []);
  });

  it("getListeningPorts works across linux, darwin, win32, and freebsd", async () => {
    setPlatform("linux");
    mockNativeFsAndExec({
      exec: async (_cmd, args) => {
        assert.deepEqual(args, ["-tulnH"]);
        return { stdout: "tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:*\n" };
      }
    });
    assert.equal((await getListeningPorts())[0].localPort, 22);

    setPlatform("darwin");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: "tcp4 0 0 127.0.0.1.3000 *.* LISTEN\ntcp4 0 0 127.0.0.1.5000 1.1.1.1.443 ESTABLISHED\n"
      })
    });
    const macPorts = await getListeningPorts();
    assert.equal(macPorts.length, 1);
    assert.equal(macPorts[0].localPort, 3000);

    setPlatform("win32");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify([
          { State: "Listen", LocalAddress: "0.0.0.0", LocalPort: 80, RemoteAddress: "0.0.0.0", RemotePort: 0 },
          { State: "Established", LocalAddress: "10.0.0.1", LocalPort: 5555, RemoteAddress: "1.1.1.1", RemotePort: 443 }
        ])
      })
    });
    const winPorts = await getListeningPorts();
    assert.equal(winPorts.length, 1);
    assert.equal(winPorts[0].localPort, 80);

    setPlatform("freebsd");
    assert.deepEqual(await getListeningPorts(), []);
  });

  it("getFirewallRules handles linux ufw->nft->iptables chain, darwin, win32, and freebsd", async () => {
    setPlatform("linux");
    mockNativeFsAndExec({ exec: async (cmd) => { if (cmd === "ufw") return { stdout: "Status: active\n" }; throw new Error("nope"); } });
    assert.deepEqual(await getFirewallRules(), { backend: "ufw", raw: "Status: active" });

    mockNativeFsAndExec({ exec: async (cmd) => { if (cmd === "nft") return { stdout: "table inet filter {}\n" }; throw new Error("nope"); } });
    assert.deepEqual(await getFirewallRules(), { backend: "nftables", raw: "table inet filter {}" });

    mockNativeFsAndExec({ exec: async (cmd) => { if (cmd === "iptables") return { stdout: "-P INPUT ACCEPT\n" }; throw new Error("nope"); } });
    assert.deepEqual(await getFirewallRules(), { backend: "iptables", raw: "-P INPUT ACCEPT" });

    setPlatform("darwin");
    mockNativeFsAndExec({
      exec: async (_cmd, args) => ({ stdout: args[0] === "--getglobalstate" ? "Firewall is enabled.\n" : "app1\n" })
    });
    assert.deepEqual(await getFirewallRules(), { backend: "socketfilterfw", globalState: "Firewall is enabled.", apps: "app1" });

    setPlatform("win32");
    mockNativeFsAndExec({
      exec: async () => ({
        stdout: JSON.stringify([{ DisplayName: "Allow SSH", Direction: "Inbound", Action: "Allow", Profile: "Private" }])
      })
    });
    assert.deepEqual(await getFirewallRules(), {
      backend: "windows-firewall",
      rules: [{ name: "Allow SSH", direction: "Inbound", action: "Allow", profile: "Private" }]
    });

    setPlatform("freebsd");
    await assert.rejects(() => getFirewallRules(), { code: "UNSUPPORTED_PLATFORM" });
  });

  it("getAdvancedNetworkInfo supports basic and advanced modes across OSes and isolates errors", async () => {
    mock.method(dns, "getServers", () => ["1.1.1.1"]);
    for (const platform of ["linux", "darwin", "win32"]) {
      setPlatform(platform);
      mockNativeFsAndExec({
        files: { "/etc/resolv.conf": "nameserver 1.1.1.1\nsearch test.local\n" },
        exec: async () => ({ stdout: platform === "win32" ? JSON.stringify([]) : "" })
      });
      const basic = await getAdvancedNetworkInfo({ mode: "basic", sections: ["dnsConfig"] });
      assert.equal(basic.metadata.platform, platform);
      assert.equal(basic.metadata.mode, "basic");
      assert.equal(basic.dnsConfig?.available, true);
      assert.equal(basic.firewall, undefined);

      const adv = await getAdvancedNetworkInfo({ mode: "advanced", sections: ["dnsConfig", "firewall"] });
      assert.equal(adv.metadata.platform, platform);
      assert.equal(adv.metadata.mode, "advanced");
      assert.equal(adv.dnsConfig?.available, true);
      assert.equal(typeof adv.firewall?.available, "boolean");
    }

    setPlatform("freebsd");
    const fb = await getAdvancedNetworkInfo({ mode: "advanced", sections: ["gateway", "firewall"] });
    assert.equal(fb.gateway?.available, false);
    assert.equal(fb.firewall?.available, false);
    assert.equal(fb.metadata.platform, "freebsd");
  });
});

// ============================================================================
// 5. Core network functions (all 12 across simulated linux, darwin, win32)
// ============================================================================
describe("Cross-OS: Core network functions (12 functions across linux, darwin, win32)", () => {
  for (const platform of ["linux", "darwin", "win32"]) {
    it(`verifies all 12 core network functions on ${platform}`, async () => {
      mockOsProfile(platform);
      mock.method(dns, "lookup", async (_host, opts) => (
        opts?.all
          ? [{ address: "93.184.216.34", family: 4 }, { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 }]
          : { address: "93.184.216.34", family: 4 }
      ));
      mock.method(dns, "resolve4", async () => ["93.184.216.34"]);
      mock.method(dns, "resolve6", async () => ["2606:2800:220:1:248:1893:25c8:1946"]);
      mock.method(dns, "resolveMx", async () => [{ exchange: "mail.example.com", priority: 10 }]);
      mock.method(dns, "resolveTxt", async () => [["v=spf1"]]);
      mock.method(dns, "resolveNs", async () => ["ns1.example.com"]);
      mock.method(dns, "resolveCname", async () => ["alias.example.com"]);
      mock.method(dns, "resolveSoa", async () => ({ nsname: "ns1.example.com", serial: 1 }));
      mock.method(dns, "resolveSrv", async () => [{ name: "svc.example.com", port: 443, priority: 1, weight: 1 }]);
      mock.method(dns, "reverse", async (ip) => (ip.includes(":") ? ["v6.example.com"] : ["v4.example.com"]));
      mock.method(dns, "getServers", () => ["8.8.8.8"]);

      globalThis.fetch = /** @type {any} */ (mock.fn(async (url) => {
        const u = String(url);
        if (u.includes("api4.ipify.org")) return { ok: true, status: 200, json: async () => ({ ip: "203.0.113.1" }) };
        if (u.includes("api6.ipify.org")) return { ok: true, status: 200, json: async () => ({ ip: "2001:db8::1" }) };
        if (u.includes("ipwho.is")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              ip: "203.0.113.1",
              country: "US",
              country_code: "US",
              connection: { isp: "ISP", asn: 64512 }
            })
          };
        }
        return { ok: true, status: 200, statusText: "OK", body: { cancel: async () => {} } };
      }));

      // 1. getBasicNetworkInfo
      assert.equal(getBasicNetworkInfo().os.platform, platform);
      // 2. getIpAddresses
      assert.ok(getIpAddresses().all.length >= 2);
      // 3. lookupDns (all: true and all: false)
      assert.equal((await lookupDns("example.com", { all: true })).addresses.length, 2);
      assert.equal((await lookupDns("example.com", { all: false })).addresses.length, 1);
      // 4. getDnsRecords
      assert.equal((await getDnsRecords("example.com")).records.A.available, true);
      // 5. reverseDnsLookup (IPv4 & IPv6)
      assert.equal((await reverseDnsLookup("8.8.8.8")).family, "IPv4");
      assert.equal((await reverseDnsLookup("2001:4860:4860::8888")).family, "IPv6");
      // 6. getDnsServers
      assert.deepEqual(getDnsServers(), ["8.8.8.8"]);

      // 7 & 8. checkTcpConnectivity & checkPortAccessibility
      const server = createServer((socket) => socket.end());
      await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      try {
        assert.equal((await checkTcpConnectivity({ host: "127.0.0.1", port, timeout: 1500 })).connected, true);
        assert.equal((await checkPortAccessibility("127.0.0.1", port, { timeout: 1500 })).accessible, true);
      } finally {
        await new Promise((resolve) => server.close(() => resolve(undefined)));
      }

      // 9 & 10. checkHttpConnectivity & checkHttpsConnectivity
      assert.equal((await checkHttpConnectivity({ url: "http://example.com", timeout: 1500 })).connected, true);
      assert.equal((await checkHttpsConnectivity({ url: "https://example.com", timeout: 1500 })).connected, true);

      // 11 & 12. getPublicIp & getPublicNetworkInfo
      assert.equal((await getPublicIp({ family: "both" })).ipv4?.data, "203.0.113.1");
      assert.equal((await getPublicNetworkInfo()).asn.data?.number, 64512);

      mock.restoreAll();
    });
  }
});

// ============================================================================
// 6. Elevated snapshot across linux, darwin, win32, freebsd
// ============================================================================
describe("Cross-OS: collectElevatedSnapshot (linux, darwin, win32, freebsd)", () => {
  /**
   * Helper to extract OUT path and boundary from a generated POSIX script and write mock section output.
   * @param {string} scriptPath
   * @param {Record<string, string>} sections
   */
  async function writeMockPosixOutput(scriptPath, sections) {
    const script = await readFile(scriptPath, "utf8");
    const outMatch = script.match(/OUT='([^']+)'/);
    const boundaryMatch = script.match(/\\n([A-Za-z0-9_]+):%s\\n/);
    assert.ok(outMatch && boundaryMatch, "expected OUT and boundary in generated POSIX script");
    const outPath = outMatch[1];
    const boundary = boundaryMatch[1];
    const content = Object.entries(sections)
      .map(([k, v]) => `\n${boundary}:${k}\n${v}`)
      .join("\n");
    await writeFile(outPath, content, "utf8");
  }

  /**
   * Helper to extract outPath from a generated Windows PS1 script and write JSON output.
   * @param {string} scriptPath
   * @param {Record<string, unknown>} payload
   */
  async function writeMockWindowsOutput(scriptPath, payload) {
    const script = await readFile(scriptPath, "utf8");
    const outMatch = script.match(/WriteAllText\('([^']+)'/);
    assert.ok(outMatch, "expected WriteAllText target path in PS1 script");
    await writeFile(outMatch[1], JSON.stringify(payload), "utf8");
  }

  it("linux: runs /bin/sh directly when root", async () => {
    setPlatform("linux");
    /** @type {string[]} */
    const calls = [];
    setElevatedDepsForTesting({
      isRoot: () => true,
      execFileAsync: /** @type {any} */ (async (cmd, args) => {
        calls.push(cmd);
        await writeMockPosixOutput(args[0], { bios: "bios_vendor=AMI\nbios_version=1.0" });
        return { stdout: "", stderr: "" };
      })
    });
    const res = await collectElevatedSnapshot({ sections: ["bios"] });
    assert.deepEqual(calls, ["/bin/sh"]);
    assert.equal(res.bios.available, true);
    assert.equal(res.metadata.elevated, true);
  });

  it("linux: uses pkexec under GUI and falls back to sudo -n on non-permission pkexec error", async () => {
    setPlatform("linux");
    process.env.DISPLAY = ":0";
    /** @type {string[]} */
    const calls = [];
    setElevatedDepsForTesting({
      isRoot: () => false,
      isTTY: () => false,
      execFileAsync: /** @type {any} */ (async (cmd, args) => {
        calls.push(cmd);
        await writeMockPosixOutput(args[1], { bios: "bios_vendor=AMI" });
        return { stdout: "", stderr: "" };
      })
    });
    const ok = await collectElevatedSnapshot({ sections: ["bios"] });
    assert.deepEqual(calls, ["pkexec"]);
    assert.equal(ok.bios.available, true);

    calls.length = 0;
    setElevatedDepsForTesting({
      isRoot: () => false,
      isTTY: () => false,
      execFileAsync: /** @type {any} */ (async (cmd, args) => {
        calls.push(cmd);
        if (cmd === "pkexec") throw new Error("pkexec binary missing");
        await writeMockPosixOutput(args[2], { bios: "bios_vendor=AMI" });
        return { stdout: "", stderr: "" };
      })
    });
    const fb = await collectElevatedSnapshot({ sections: ["bios"] });
    assert.deepEqual(calls, ["pkexec", "sudo"]);
    assert.equal(fb.bios.available, true);
  });

  it("linux: uses runInteractive sudo on TTY and maps denial to PERMISSION_DENIED", async () => {
    setPlatform("linux");
    delete process.env.DISPLAY;
    delete process.env.WAYLAND_DISPLAY;
    let interactiveCalled = false;
    setElevatedDepsForTesting({
      isRoot: () => false,
      isTTY: () => true,
      runInteractive: async (cmd, args) => {
        interactiveCalled = true;
        assert.equal(cmd, "sudo");
        await writeMockPosixOutput(args[1], { bios: "bios_vendor=TTY" });
      }
    });
    const ok = await collectElevatedSnapshot({ sections: ["bios"] });
    assert.equal(interactiveCalled, true);
    assert.equal(ok.bios.available, true);

    setElevatedDepsForTesting({
      isRoot: () => false,
      isTTY: () => false,
      execFileAsync: /** @type {any} */ (async () => {
        throw new Error("sudo: a password is required");
      })
    });
    await assert.rejects(
      () => collectElevatedSnapshot({ sections: ["bios"] }),
      { name: "GoSeekError", code: "PERMISSION_DENIED" }
    );
  });

  it("darwin: runs /bin/sh when root, osascript with reason when non-root, and maps cancel", async () => {
    setPlatform("darwin");
    let seenCmd = "";
    setElevatedDepsForTesting({
      isRoot: () => false,
      execFileAsync: /** @type {any} */ (async (cmd, args) => {
        seenCmd = cmd;
        const scriptMatch = String(args[1]).match(/\/bin\/sh '([^']+)'/);
        assert.ok(scriptMatch, "expected script path in osascript");
        assert.ok(String(args[1]).includes("Custom Prompt"));
        await writeMockPosixOutput(scriptMatch[1].replaceAll("\\\\", "\\"), {
          bios: JSON.stringify({ SPHardwareDataType: [{ machine_model: "Mac15,6" }] })
        });
        return { stdout: "", stderr: "" };
      })
    });
    const res = await collectElevatedSnapshot({ sections: ["bios", "motherboard"], reason: "Custom Prompt" });
    assert.equal(seenCmd, "osascript");
    assert.equal(res.bios.available, true);
    assert.equal(res.motherboard.available, true);

    setElevatedDepsForTesting({
      isRoot: () => false,
      execFileAsync: /** @type {any} */ (async () => { throw new Error("User canceled."); })
    });
    await assert.rejects(
      () => collectElevatedSnapshot({ sections: ["bios"] }),
      { name: "GoSeekError", code: "PERMISSION_DENIED" }
    );
  });

  it("win32: runs direct -File when admin, UAC RunAs when non-admin, and maps cancel", async () => {
    setPlatform("win32");
    /** @type {string[]} */
    const invocations = [];
    setElevatedDepsForTesting({
      execFileAsync: /** @type {any} */ (async (_cmd, args) => {
        const joined = args.join(" ");
        invocations.push(joined);
        if (joined.includes("IsInRole")) return { stdout: "True\r\n", stderr: "" };
        const fileIdx = args.indexOf("-File");
        await writeMockWindowsOutput(args[fileIdx + 1], { bios: { available: true, data: { vendor: "AMI" } } });
        return { stdout: "", stderr: "" };
      })
    });
    const adminRes = await collectElevatedSnapshot({ sections: ["bios"] });
    assert.equal(adminRes.bios.available, true);
    assert.ok(invocations.some((s) => s.includes("-File")));

    invocations.length = 0;
    setElevatedDepsForTesting({
      execFileAsync: /** @type {any} */ (async (_cmd, args) => {
        const joined = args.join(" ");
        invocations.push(joined);
        if (joined.includes("IsInRole")) return { stdout: "False\r\n", stderr: "" };
        const match = joined.match(/-File',\s*'"([^"]+)"'/);
        assert.ok(match, "expected quoted script path in UAC command");
        await writeMockWindowsOutput(match[1], { bios: { available: true, data: { vendor: "UAC" } } });
        return { stdout: "", stderr: "" };
      })
    });
    const uacRes = await collectElevatedSnapshot({ sections: ["bios"] });
    assert.equal(uacRes.bios.available, true);
    assert.ok(invocations.some((s) => s.includes("-Verb RunAs")));

    setElevatedDepsForTesting({
      execFileAsync: /** @type {any} */ (async (_cmd, args) => {
        if (args.join(" ").includes("IsInRole")) return { stdout: "False", stderr: "" };
        throw new Error("The operation was canceled by the user.");
      })
    });
    await assert.rejects(
      () => collectElevatedSnapshot({ sections: ["bios"] }),
      { name: "GoSeekError", code: "PERMISSION_DENIED" }
    );
  });

  it("freebsd: rejects with UNSUPPORTED_PLATFORM", async () => {
    setPlatform("freebsd");
    await assert.rejects(
      () => collectElevatedSnapshot({ sections: ["bios"] }),
      { name: "GoSeekError", code: "UNSUPPORTED_PLATFORM" }
    );
  });
});

// ============================================================================
// 7. Client, Collector, Runtime, Monitor, Errors, and Browser Adapter
// ============================================================================
describe("Cross-OS: Client, collector, runtime, monitor, errors, and browser adapter", () => {
  it("getCapabilities and collectSnapshot report platform and electron runtime accurately", async () => {
    setCollectorDepsForTesting({
      native: /** @type {any} */ ({ getSystemInfo: async () => ({ ok: true }) })
    });

    for (const [platform, expectedElevated] of /** @type {Array<[string, boolean]>} */ ([
      ["linux", true],
      ["darwin", true],
      ["win32", true],
      ["freebsd", false]
    ])) {
      setPlatform(platform);
      const caps = await getCapabilities();
      assert.equal(caps.platform, platform);
      assert.equal(caps.elevatedSnapshot, expectedElevated);
      assert.equal(caps.runtime, "node");

      const snap = await collectSnapshot({ sections: ["system"] });
      assert.equal(snap.metadata.platform, platform);
      assert.equal(snap.metadata.runtime, "node");
    }

    setVersions({ node: "22.0.0", electron: "33.0.0" });
    setPlatform("darwin");
    assert.equal((await getCapabilities()).runtime, "electron");
    assert.equal((await collectSnapshot({ sections: ["system"] })).metadata.runtime, "electron");
    assert.equal(getBasicNetworkInfo().runtime, "electron");
  });

  it("collectSection, collectMetrics, createGoSeek, GoSeek, monitor, and errors work consistently", async () => {
    const fakeNative = {
      getSystemInfo: async () => ({ s: 1 }),
      getMemoryInfo: async () => ({ total: 1 }),
      getCpuTemperature: async () => ({ main: 40 }),
      getDiskIO: async () => ({ rIO: 1, wIO: 2 }),
      getNetworkStats: async () => []
    };
    setCollectorDepsForTesting({
      native: /** @type {any} */ (fakeNative),
      getCpuLoadFromOs: () => ({ avgLoad: 0, currentLoad: 1, cpus: [] }),
      getCpuSpeedFromOs: () => ({ min: 1, max: 1, avg: 1, cores: [1] })
    });
    assert.deepEqual(await collectSection("system"), { s: 1 });
    assert.equal((await collectMetrics()).cpuTemperature.available, true);

    const c1 = createGoSeek();
    const c2 = GoSeek();
    const m = createGoSeekMonitor({ interval: 500 });
    assert.equal(typeof c1.getSnapshot, "function");
    assert.equal(typeof c2.getSnapshot, "function");
    assert.equal(m.running, false);
    m.dispose();
    c1.dispose();
    c2.dispose();

    const err = createGoSeekError("x", { code: "TEST" });
    assert.equal(isGoSeekError(err), true);
    assert.ok(err instanceof GoSeekError);
  });

  it("detectRuntime identifies node, electron, browser, and unknown", () => {
    setVersions({ node: "22.0.0" });
    assert.equal(detectRuntime(), "node");

    setVersions({ node: "22.0.0", electron: "33.0.0" });
    assert.equal(detectRuntime(), "electron");

    const origProcess = globalThis.process;
    const origWindow = /** @type {any} */ (globalThis).window;
    try {
      Object.defineProperty(globalThis, "process", { value: undefined, configurable: true });
      Object.defineProperty(globalThis, "window", { value: {}, configurable: true });
      assert.equal(detectRuntime(), "browser");

      Object.defineProperty(globalThis, "window", { value: undefined, configurable: true });
      assert.equal(detectRuntime(), "unknown");
    } finally {
      Object.defineProperty(globalThis, "process", { value: origProcess, configurable: true });
      Object.defineProperty(globalThis, "window", { value: origWindow, configurable: true });
    }
  });

  it("browser adapter handles Windows, macOS, Linux, Android, and minimal navigator profiles", async () => {
    const profiles = [
      { userAgentData: { platform: "Windows" }, userAgent: "Edge", hardwareConcurrency: 16, deviceMemory: 8 },
      { userAgentData: { platform: "macOS" }, userAgent: "Safari", hardwareConcurrency: 10, deviceMemory: 8 },
      { platform: "Linux x86_64", userAgent: "Firefox", hardwareConcurrency: 8 },
      { userAgentData: { platform: "Android" }, userAgent: "Chrome Mobile", hardwareConcurrency: 8, deviceMemory: 4 },
      undefined
    ];

    for (const profile of profiles) {
      setNavigator(profile);
      const client = profile === undefined ? BrowserGoSeek() : createBrowserGoSeek();
      const caps = await client.getCapabilities();
      const snap = await client.getSnapshot();
      const sys = await client.getSystemInfo();
      const cpu = await client.getCpuInfo();
      const metrics = await client.getMetrics();
      assert.equal(caps.runtime, "browser");
      assert.equal(snap.metadata.runtime, "browser");
      assert.equal(sys.platform, profile?.userAgentData?.platform ?? profile?.platform ?? null);
      assert.equal(cpu.logicalCores, profile?.hardwareConcurrency ?? null);
      assert.equal(snap.memory.available, typeof profile?.deviceMemory === "number");
      assert.equal(metrics.metadata.runtime, "browser");
      client.dispose();
    }
  });
});
