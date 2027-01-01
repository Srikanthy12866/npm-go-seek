import { collectSection } from "./collector.js";
import { checkHttpConnectivity, checkTcpConnectivity } from "./network/connectivity.js";
import { lookupDns } from "./network/dns.js";
import { getTlsCertificate } from "./network/tls.js";

/**
 * Run a one-call diagnostic health check across host resources and optional network targets.
 *
 * @param {{
 *   maxMemoryPercent?: number,
 *   maxDiskPercent?: number,
 *   minBatteryPercent?: number,
 *   minTlsDays?: number,
 *   dnsHosts?: readonly string[],
 *   httpUrls?: readonly string[],
 *   tcpTargets?: ReadonlyArray<{ host: string, port: number }>,
 *   tlsHosts?: ReadonlyArray<string | { host: string, port?: number }>,
 *   timeout?: number
 * }} [options]
 */
export async function runHealthCheck({
  maxMemoryPercent = 90,
  maxDiskPercent = 90,
  minBatteryPercent = 15,
  minTlsDays = 14,
  dnsHosts = [],
  httpUrls = [],
  tcpTargets = [],
  tlsHosts = [],
  timeout = 5000
} = {}) {
  /** @type {Array<{ name: string, status: "pass" | "warn" | "fail", detail: string, value?: unknown }>} */
  const checks = [];

  // 1. Memory pressure check
  try {
    const mem = /** @type {{ total?: number, used?: number, available?: number }} */ (await collectSection("memory"));
    const total = Number(mem?.total ?? 0);
    const available = Number(mem?.available ?? 0);
    const used = total > 0 ? Math.max(0, total - available) : Number(mem?.used ?? 0);
    const percent = total > 0 ? Number(((used / total) * 100).toFixed(1)) : 0;
    const status = percent > maxMemoryPercent ? "warn" : "pass";
    checks.push({
      name: "memory",
      status,
      detail: `${percent}% used (threshold: ${maxMemoryPercent}%)`,
      value: { usedPercent: percent, totalBytes: total, availableBytes: available }
    });
  } catch (err) {
    checks.push({
      name: "memory",
      status: "warn",
      detail: err instanceof Error ? err.message : String(err)
    });
  }

  // 2. Disk free-space check
  try {
    const disks = /** @type {{ filesystems?: Array<{ mount?: string, use?: number }> }} */ (await collectSection("disks"));
    const filesystems = Array.isArray(disks?.filesystems) ? disks.filesystems : [];
    const worst = filesystems.reduce(
      (acc, fs) => (Number(fs.use ?? 0) > Number(acc?.use ?? -1) ? fs : acc),
      /** @type {{ mount?: string, use?: number } | null} */ (null)
    );
    if (worst) {
      const use = Number(worst.use ?? 0);
      checks.push({
        name: "disk",
        status: use > maxDiskPercent ? "warn" : "pass",
        detail: `${worst.mount || "/"} is ${use}% full (threshold: ${maxDiskPercent}%)`,
        value: { mount: worst.mount, usedPercent: use }
      });
    } else {
      checks.push({ name: "disk", status: "pass", detail: "No mounted filesystems reported." });
    }
  } catch (err) {
    checks.push({
      name: "disk",
      status: "warn",
      detail: err instanceof Error ? err.message : String(err)
    });
  }

  // 3. Battery check (if host has a battery)
  try {
    const bat = /** @type {{ hasBattery?: boolean, percent?: number | null, isCharging?: boolean, acConnected?: boolean }} */ (
      await collectSection("battery")
    );
    if (bat?.hasBattery && typeof bat.percent === "number") {
      const low = bat.percent < minBatteryPercent && !bat.acConnected && !bat.isCharging;
      checks.push({
        name: "battery",
        status: low ? "warn" : "pass",
        detail: `${bat.percent}%${bat.acConnected ? " (AC connected)" : bat.isCharging ? " (charging)" : ""}`,
        value: { percent: bat.percent, acConnected: Boolean(bat.acConnected) }
      });
    } else {
      checks.push({ name: "battery", status: "pass", detail: "No battery present (desktop / AC)." });
    }
  } catch {
    checks.push({ name: "battery", status: "pass", detail: "Battery sensor unavailable." });
  }

  // 4. Optional DNS checks
  await Promise.all(
    dnsHosts.map(async (host) => {
      try {
        const res = await lookupDns(host, { family: 0, all: true });
        checks.push({
          name: `dns:${host}`,
          status: res.addresses.length > 0 ? "pass" : "fail",
          detail: `Resolved ${res.addresses.length} address(es)`,
          value: res.addresses
        });
      } catch (err) {
        checks.push({
          name: `dns:${host}`,
          status: "fail",
          detail: err instanceof Error ? err.message : String(err)
        });
      }
    })
  );

  // 5. Optional HTTP(S) checks
  await Promise.all(
    httpUrls.map(async (url) => {
      try {
        const res = await checkHttpConnectivity({ url, timeout });
        checks.push({
          name: `http:${url}`,
          status: res.ok ? "pass" : res.connected ? "warn" : "fail",
          detail: res.connected ? `HTTP ${res.statusCode} in ${res.latencyMs}ms` : res.error || res.status,
          value: { statusCode: res.statusCode, latencyMs: res.latencyMs }
        });
      } catch (err) {
        checks.push({
          name: `http:${url}`,
          status: "fail",
          detail: err instanceof Error ? err.message : String(err)
        });
      }
    })
  );

  // 6. Optional TCP checks
  await Promise.all(
    tcpTargets.map(async (target) => {
      try {
        const res = await checkTcpConnectivity({ host: target.host, port: target.port, timeout });
        checks.push({
          name: `tcp:${target.host}:${target.port}`,
          status: res.connected ? "pass" : "fail",
          detail: res.connected ? `Reachable in ${res.latencyMs}ms` : res.error || res.status,
          value: { connected: res.connected, latencyMs: res.latencyMs }
        });
      } catch (err) {
        checks.push({
          name: `tcp:${target.host}:${target.port}`,
          status: "fail",
          detail: err instanceof Error ? err.message : String(err)
        });
      }
    })
  );

  // 7. Optional TLS expiry checks
  await Promise.all(
    tlsHosts.map(async (entry) => {
      const host = typeof entry === "string" ? entry : entry.host;
      const port = typeof entry === "string" ? 443 : entry.port ?? 443;
      try {
        const cert = await getTlsCertificate({ host, port, timeout });
        const days = cert.daysRemaining ?? 0;
        const status = cert.expired || !cert.authorized ? "fail" : days < minTlsDays ? "warn" : "pass";
        checks.push({
          name: `tls:${host}:${port}`,
          status,
          detail: `${cert.authorized ? "Authorized" : "Unauthorized"}, expires in ${days}d (${cert.protocol})`,
          value: { daysRemaining: days, expired: cert.expired, authorized: cert.authorized }
        });
      } catch (err) {
        checks.push({
          name: `tls:${host}:${port}`,
          status: "fail",
          detail: err instanceof Error ? err.message : String(err)
        });
      }
    })
  );

  const summary = {
    total: checks.length,
    passed: checks.filter((c) => c.status === "pass").length,
    warnings: checks.filter((c) => c.status === "warn").length,
    failed: checks.filter((c) => c.status === "fail").length
  };

  return {
    healthy: summary.failed === 0,
    status: summary.failed > 0 ? "fail" : summary.warnings > 0 ? "warn" : "pass",
    summary,
    checks,
    metadata: {
      platform: process.platform,
      runtime: process.versions?.electron ? "electron" : "node",
      checkedAt: new Date().toISOString()
    }
  };
}

export const doctor = runHealthCheck;
