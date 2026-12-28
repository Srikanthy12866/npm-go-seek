import { describe, it, expect } from "vitest";
import {
  toArray,
  parseKeyValues,
  getCpuLoadFromOs,
  resetCpuLoadSample,
  getCpuSpeedFromOs,
  getMemoryFromOs,
  getNetworkInterfacesFromOs,
  getCpuFromOs,
  getSystemFromOs
} from "../src/core/native/helpers.js";
import { getNativeProvider } from "../src/core/native/index.js";
import { parseMacOsNetstatStats } from "../src/core/native/macos.js";
import { logResult } from "./logHelper.js";

describe("Native Node.js helpers", () => {
  it("normalizes values with toArray", () => {
    expect(toArray(null)).toEqual([]);
    expect(toArray(undefined)).toEqual([]);
    expect(toArray({ a: 1 })).toEqual([{ a: 1 }]);
    expect(toArray([1, 2])).toEqual([1, 2]);
  });

  it("parses key=value text lines", () => {
    const text = 'NAME="Ubuntu"\nVERSION_ID=24.04\n# comment\nEMPTY=';
    const parsed = parseKeyValues(text);
    logResult("parseKeyValues", parsed);
    expect(parsed).toEqual({
      NAME: "Ubuntu",
      VERSION_ID: "24.04",
      EMPTY: ""
    });
  });

  it("returns basic OS, CPU, memory, and network data without subprocesses", () => {
    const sys = getSystemFromOs();
    logResult("getSystemFromOs", sys);
    expect(sys.platform).toBe(process.platform);
    expect(sys.arch).toBe(process.arch);
    expect(typeof sys.hostname).toBe("string");

    const cpu = getCpuFromOs();
    logResult("getCpuFromOs", cpu);
    expect(cpu.cores).toBeGreaterThan(0);

    const mem = getMemoryFromOs();
    logResult("getMemoryFromOs", mem);
    expect(mem.total).toBeGreaterThan(0);
    expect(mem.free).toBeGreaterThanOrEqual(0);
    expect(mem.used).toBeGreaterThanOrEqual(0);

    const nets = getNetworkInterfacesFromOs();
    logResult("getNetworkInterfacesFromOs", nets);
    expect(Array.isArray(nets)).toBe(true);
  });

  it("computes CPU load deltas and CPU speed readings", () => {
    resetCpuLoadSample();
    const first = getCpuLoadFromOs();
    expect(first.currentLoad).toBeGreaterThanOrEqual(0);
    expect(first.currentLoad).toBeLessThanOrEqual(100);
    expect(first.cpus.length).toBeGreaterThan(0);

    const second = getCpuLoadFromOs();
    logResult("getCpuLoadFromOs", second);
    expect(second.currentLoad).toBeGreaterThanOrEqual(0);
    expect(second.currentLoad).toBeLessThanOrEqual(100);

    const speed = getCpuSpeedFromOs();
    logResult("getCpuSpeedFromOs", speed);
    expect(speed.avg).toBeGreaterThanOrEqual(0);
    expect(speed.cores.length).toBeGreaterThan(0);
  });

  it("returns a complete platform native provider", () => {
    const provider = getNativeProvider();
    expect(typeof provider.getSystemInfo).toBe("function");
    expect(typeof provider.getCpuInfo).toBe("function");
    expect(typeof provider.getMemoryInfo).toBe("function");
    expect(typeof provider.getMotherboardInfo).toBe("function");
    expect(typeof provider.getBiosInfo).toBe("function");
    expect(typeof provider.getGpuInfo).toBe("function");
    expect(typeof provider.getDiskInfo).toBe("function");
    expect(typeof provider.getNetworkInfo).toBe("function");
    expect(typeof provider.getUsbDevices).toBe("function");
    expect(typeof provider.getPciDevices).toBe("function");
    expect(typeof provider.getInstalledSoftware).toBe("function");
    expect(typeof provider.getCpuTemperature).toBe("function");
    expect(typeof provider.getDiskIO).toBe("function");
    expect(typeof provider.getNetworkStats).toBe("function");
  });

  it("parses both 10-column and 11-column macOS netstat -ibn rows accurately", () => {
    const sample = [
      "Name  Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll",
      "lo0   16384 <Link#1>                         12345     0    6789012    12345     0    9876543     0",
      "en0   1500  <Link#4>      a4:83:e7:11:22:33  50000     0   40000000    30000     0   20000000     0",
      "en0   1500  192.168.1     192.168.1.10       50000     0   40000000    30000     0   20000000     0"
    ].join("\n");

    expect(parseMacOsNetstatStats(sample)).toEqual([
      { iface: "lo0", rx_bytes: 6789012, tx_bytes: 9876543 },
      { iface: "en0", rx_bytes: 40000000, tx_bytes: 20000000 }
    ]);
  });
});
