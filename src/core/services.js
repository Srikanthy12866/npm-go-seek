import { runCommand, toArray } from "./native/helpers.js";

/**
 * Parse `systemctl list-units --type=service --all --no-legend --no-pager --plain` output.
 * @param {string} text
 * @returns {Array<{ name: string, displayName: string, status: string, loadState: string, subState: string, description: string }>}
 */
export function parseSystemctlServices(text) {
  /** @type {Array<{ name: string, displayName: string, status: string, loadState: string, subState: string, description: string }>} */
  const services = [];
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^(\S+\.service)\s+(\S+)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/);
    if (!match) continue;
    const [, unit, loadState, activeState, subState, desc = ""] = match;
    const name = unit.replace(/\.service$/i, "");
    const status = subState === "running" || activeState === "active"
      ? "running"
      : activeState === "failed"
      ? "failed"
      : "stopped";
    services.push({
      name,
      displayName: unit,
      status,
      loadState,
      subState,
      description: desc.trim()
    });
  }
  return services;
}

/**
 * Parse `launchctl list` tabular output on macOS.
 * @param {string} text
 * @returns {Array<{ name: string, displayName: string, status: string, pid: number | null, lastExitStatus: number | null }>}
 */
export function parseLaunchctlServices(text) {
  /** @type {Array<{ name: string, displayName: string, status: string, pid: number | null, lastExitStatus: number | null }>} */
  const services = [];
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^PID\s+Status\s+Label/i.test(line)) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 3) continue;
    const pid = parts[0] === "-" ? null : Number(parts[0]);
    const exitCode = parts[1] === "-" ? null : Number(parts[1]);
    const label = parts.slice(2).join(" ");
    services.push({
      name: label,
      displayName: label,
      status: pid && Number.isFinite(pid) ? "running" : "stopped",
      pid: Number.isFinite(pid) ? pid : null,
      lastExitStatus: Number.isFinite(exitCode) ? exitCode : null
    });
  }
  return services;
}

/**
 * Parse PowerShell `Get-Service | Select-Object Name,DisplayName,Status,StartType | ConvertTo-Json` output.
 * @param {string} jsonText
 * @returns {Array<{ name: string, displayName: string, status: string, startType: string }>}
 */
export function parseWindowsServices(jsonText) {
  if (!jsonText || !jsonText.trim()) return [];
  const rows = toArray(JSON.parse(jsonText));
  const statusMap = {
    1: "stopped",
    2: "starting",
    3: "stopping",
    4: "running",
    5: "resuming",
    6: "pausing",
    7: "paused"
  };
  return rows
    .filter((r) => r && r.Name)
    .map((r) => {
      const rawStatus = r.Status;
      const status = typeof rawStatus === "number"
        ? statusMap[rawStatus] ?? "unknown"
        : String(rawStatus ?? "unknown").toLowerCase();
      return {
        name: String(r.Name),
        displayName: String(r.DisplayName ?? r.Name),
        status,
        startType: String(r.StartType ?? "")
      };
    });
}

/**
 * List OS services / daemons across Windows, Linux, and macOS.
 * @param {{
 *   state?: "all" | "running" | "stopped" | "failed",
 *   search?: string,
 *   limit?: number
 * }} [options]
 */
export async function getServices({ state = "all", search = "", limit } = {}) {
  const platform = process.platform;
  /** @type {Array<Record<string, unknown>>} */
  let list = [];

  if (platform === "win32") {
    const out = await runCommand("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; Get-Service | Select-Object Name, DisplayName, Status, StartType | ConvertTo-Json -Depth 3 -Compress"
    ]);
    list = parseWindowsServices(out);
  } else if (platform === "linux") {
    const out = await runCommand("systemctl", [
      "list-units",
      "--type=service",
      "--all",
      "--no-legend",
      "--no-pager",
      "--plain"
    ]);
    list = parseSystemctlServices(out);
  } else if (platform === "darwin") {
    const out = await runCommand("launchctl", ["list"]);
    list = parseLaunchctlServices(out);
  } else {
    throw new Error(`Service inspection is not supported on platform: ${platform}`);
  }

  const normalizedState = String(state || "all").toLowerCase();
  const q = String(search || "").trim().toLowerCase();

  let filtered = list.filter((svc) => {
    if (normalizedState !== "all" && String(svc.status ?? "").toLowerCase() !== normalizedState) {
      return false;
    }
    if (q) {
      const hay = `${svc.name ?? ""} ${svc.displayName ?? ""} ${svc.description ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (typeof limit === "number" && Number.isFinite(limit) && limit >= 0) {
    filtered = filtered.slice(0, Math.floor(limit));
  }

  return filtered;
}
