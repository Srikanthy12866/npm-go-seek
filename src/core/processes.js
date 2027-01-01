import { EventEmitter } from "node:events";
import { readlink } from "node:fs/promises";
import { getNativeProvider } from "./native/index.js";
import { readText, runCommand, toArray } from "./native/helpers.js";

/**
 * Split a raw command line string into individual tokens while respecting single and double quotes.
 * @param {string} commandLine
 * @returns {string[]}
 */
export function splitCommandLine(commandLine) {
  const input = String(commandLine ?? "").trim();
  if (!input) return [];
  /** @type {string[]} */
  const tokens = [];
  let current = "";
  /** @type {string | null} */
  let quote = null;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      if (ch === "\\" && quote === "\"" && i + 1 < input.length && (input[i + 1] === "\"" || input[i + 1] === "\\")) {
        current += input[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === "\"" || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

/**
 * Normalize OS-specific process state codes into human-readable statuses.
 * @param {string} rawState
 * @returns {"running" | "sleeping" | "stopped" | "zombie" | "idle" | "unknown"}
 */
export function normalizeProcessStatus(rawState) {
  const s = String(rawState ?? "").trim();
  if (!s) return "unknown";
  const first = s[0].toUpperCase();
  if (first === "R") return "running";
  if (first === "S" || first === "D") return "sleeping";
  if (first === "T" || first === "t") return "stopped";
  if (first === "Z") return "zombie";
  if (first === "I") return "idle";
  if (/running/i.test(s)) return "running";
  if (/sleep|wait/i.test(s)) return "sleeping";
  if (/stop|suspend|terminated/i.test(s)) return "stopped";
  return "unknown";
}

/**
 * Classify whether a process represents an interactive user-facing application or a background process.
 * @param {Record<string, unknown>} proc
 * @returns {boolean} True when classified as a user-facing application; false for background processes/daemons.
 */
export function isApplicationProcess(proc) {
  if (proc.hasWindow === true) return true;
  const exe = String(proc.executablePath ?? "");
  const name = String(proc.name ?? "");
  const cmd = String(proc.commandLine ?? "");
  const user = String(proc.user ?? "").toLowerCase();

  // macOS GUI app bundles
  if (/\.app\/Contents\/MacOS\//i.test(exe) || /\.app\/Contents\/MacOS\//i.test(cmd)) {
    return true;
  }
  // Obvious background/kernel/system accounts & daemons
  if (!name || name.startsWith("[") || /^(root|system|local service|network service|nt authority|daemon|nobody)$/i.test(user)) {
    return false;
  }
  if (/(?:^|\s)(?:daemon|service|helper|agent|updater|watchdog|svchost|conhost|dbus|systemd|kworker)/i.test(`${name} ${exe}`)) {
    return false;
  }
  // Linux/desktop common interactive applications
  if (/^(chrome|chromium|firefox|brave|edge|msedge|code|cursor|electron|slack|discord|spotify|vlc|gnome-terminal|konsole|alacritty|kitty|nautilus|explorer|finder|safari|notepad|calculator)/i.test(name)) {
    return true;
  }
  return false;
}

/**
 * Filter a list of process records by name, PID(s), and classification (`all` | `apps` | `background`).
 * @param {Array<Record<string, unknown>>} list
 * @param {{
 *   type?: "all" | "apps" | "background",
 *   name?: string,
 *   search?: string,
 *   pid?: number,
 *   pids?: readonly number[],
 *   sortBy?: "cpu" | "memory" | "pid" | "name",
 *   limit?: number
 * }} [options]
 */
export function filterProcesses(list, options = {}) {
  const {
    type = "all",
    name = "",
    search = "",
    pid,
    pids,
    sortBy = "cpu",
    limit
  } = options;

  const query = String(name || search || "").trim().toLowerCase();
  const pidSet = new Set([
    ...(typeof pid === "number" && Number.isFinite(pid) ? [pid] : []),
    ...(Array.isArray(pids) ? pids.filter((n) => typeof n === "number" && Number.isFinite(n)) : [])
  ]);

  let filtered = list.filter((p) => {
    if (pidSet.size > 0 && !pidSet.has(Number(p.pid))) return false;
    if (type === "apps" && !p.isApplication) return false;
    if (type === "background" && p.isApplication) return false;
    if (query) {
      const hay = `${p.name ?? ""} ${p.executablePath ?? ""} ${p.commandLine ?? ""} ${p.user ?? ""}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (sortBy === "memory") {
    filtered = [...filtered].sort((a, b) => Number(b.memoryBytes ?? 0) - Number(a.memoryBytes ?? 0));
  } else if (sortBy === "pid") {
    filtered = [...filtered].sort((a, b) => Number(a.pid ?? 0) - Number(b.pid ?? 0));
  } else if (sortBy === "name") {
    filtered = [...filtered].sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")));
  } else {
    filtered = [...filtered].sort((a, b) => Number(b.cpuPercent ?? 0) - Number(a.cpuPercent ?? 0));
  }

  if (typeof limit === "number" && Number.isFinite(limit) && limit >= 0) {
    filtered = filtered.slice(0, Math.floor(limit));
  }

  return filtered;
}

/**
 * Parse PowerShell combined `Win32_Process` + `Get-Process` JSON output into detailed process objects.
 * @param {string} jsonText
 */
export function parseWindowsDetailedProcesses(jsonText) {
  if (!jsonText || !jsonText.trim()) return [];
  const rows = toArray(JSON.parse(jsonText));
  return rows
    .filter((r) => r && r.pid !== undefined && r.pid !== null)
    .map((r) => {
      const commandLine = r.commandLine ? String(r.commandLine) : null;
      const tokens = commandLine ? splitCommandLine(commandLine) : [];
      const executablePath = r.executablePath
        ? String(r.executablePath)
        : tokens[0] ?? null;
      const args = tokens.length > 1 ? tokens.slice(1) : [];
      const rawStatus = r.responding === false ? "stopped" : "running";
      const accessError = r.accessError ? String(r.accessError) : null;
      /** @type {Record<string, unknown>} */
      const entry = {
        pid: Number(r.pid),
        ppid: r.ppid !== null && r.ppid !== undefined ? Number(r.ppid) : null,
        name: String(r.name ?? ""),
        executablePath,
        commandLine,
        args,
        user: r.user ? String(r.user) : null,
        cpuPercent: typeof r.cpuPercent === "number" ? Number(r.cpuPercent.toFixed(2)) : 0,
        memPercent: typeof r.memPercent === "number" ? Number(r.memPercent.toFixed(2)) : 0,
        memoryBytes: Number(r.memoryBytes ?? 0),
        startTime: r.startTime ? String(r.startTime) : null,
        status: rawStatus,
        state: rawStatus,
        cwd: r.cwd ? String(r.cwd) : null,
        hasWindow: Boolean(r.hasWindow),
        accessError
      };
      entry.isApplication = isApplicationProcess(entry);
      return entry;
    });
}

/**
 * Parse POSIX detailed `ps` output (`pid ppid pcpu pmem rss stat user lstart comm args`).
 * Expected format generated with `ps -eo pid=,ppid=,pcpu=,pmem=,rss=,stat=,user=,etimes=,comm=,args=`
 * @param {string} text
 * @param {number} [nowMs]
 */
export function parsePosixDetailedProcesses(text, nowMs = Date.now()) {
  /** @type {Array<Record<string, unknown>>} */
  const list = [];
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(
      /^(\d+)\s+(\d+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\d+)\s+(\S+)\s*(.*)$/
    );
    if (!match) continue;
    const [, pidStr, ppidStr, cpuStr, memStr, rssStr, state, user, etimesStr, comm, rawArgs] = match;
    const pid = Number(pidStr);
    const etimes = Number(etimesStr);
    const commandLine = rawArgs && rawArgs.trim() ? rawArgs.trim() : comm;
    const tokens = splitCommandLine(commandLine);
    const executablePath = tokens[0] && (tokens[0].startsWith("/") || tokens[0].includes("/"))
      ? tokens[0]
      : null;
    const args = tokens.length > 1 ? tokens.slice(1) : [];
    const startTime = Number.isFinite(etimes) && etimes >= 0
      ? new Date(nowMs - etimes * 1000).toISOString()
      : null;
    const status = normalizeProcessStatus(state);
    /** @type {Record<string, unknown>} */
    const entry = {
      pid,
      ppid: Number(ppidStr),
      name: comm,
      executablePath,
      commandLine,
      args,
      user,
      cpuPercent: Number(cpuStr),
      memPercent: Number(memStr),
      memoryBytes: Number(rssStr) * 1024,
      startTime,
      status,
      state,
      cwd: null,
      hasWindow: false,
      accessError: null
    };
    entry.isApplication = isApplicationProcess(entry);
    list.push(entry);
  }
  return list;
}

/**
 * Safely enrich a Linux process record from `/proc/<pid>` without failing on EACCES/EPERM/ENOENT.
 * @param {Record<string, unknown>} proc
 * @param {boolean} includeCwd
 */
async function enrichLinuxProcRecord(proc, includeCwd) {
  const pid = Number(proc.pid);
  if (!Number.isFinite(pid) || pid <= 0) return proc;
  /** @type {string[]} */
  const errors = [];

  if (!proc.executablePath) {
    try {
      proc.executablePath = await readlink(`/proc/${pid}/exe`);
    } catch (err) {
      const code = /** @type {{ code?: string }} */ (err)?.code;
      if (code === "EACCES" || code === "EPERM") errors.push(`exe: ${code}`);
    }
  }

  if (includeCwd && !proc.cwd) {
    try {
      proc.cwd = await readlink(`/proc/${pid}/cwd`);
    } catch (err) {
      const code = /** @type {{ code?: string }} */ (err)?.code;
      if (code === "EACCES" || code === "EPERM") errors.push(`cwd: ${code}`);
    }
  }

  if (!proc.commandLine) {
    const rawCmd = await readText(`/proc/${pid}/cmdline`);
    if (rawCmd) {
      const parts = rawCmd.split("\0").filter(Boolean);
      if (parts.length > 0) {
        proc.commandLine = parts.join(" ");
        proc.args = parts.slice(1);
        if (!proc.executablePath) proc.executablePath = parts[0];
      }
    }
  }

  if (errors.length > 0) {
    proc.accessError = errors.join("; ");
  }
  proc.isApplication = isApplicationProcess(proc);
  return proc;
}

/**
 * Collect detailed running processes across Windows, Linux, and macOS with graceful
 * permission/access error handling (never throws for inaccessible individual processes).
 *
 * @param {{
 *   type?: "all" | "apps" | "background",
 *   name?: string,
 *   search?: string,
 *   pid?: number,
 *   pids?: readonly number[],
 *   sortBy?: "cpu" | "memory" | "pid" | "name",
 *   limit?: number,
 *   includeCwd?: boolean
 * }} [options]
 */
export async function getDetailedProcesses(options = {}) {
  const { includeCwd = true } = options;
  const platform = process.platform;
  /** @type {Array<Record<string, unknown>>} */
  let list = [];

  if (platform === "win32") {
    const psScript = [
      "$ErrorActionPreference = 'SilentlyContinue'",
      "$ProgressPreference = 'SilentlyContinue'",
      "$cim = @{}",
      "Get-CimInstance -ClassName Win32_Process | ForEach-Object { $cim[$_.ProcessId] = $_ }",
      "$out = @(Get-Process | ForEach-Object {",
      "  $p = $_; $c = $cim[$p.Id]; $err = $null; $exe = $null; $cmd = $null; $ppid = $null; $st = $null; $usr = $null",
      "  try { $exe = $p.Path } catch { $err = 'access_denied' }",
      "  if ($c) {",
      "    if (-not $exe -and $c.ExecutablePath) { $exe = $c.ExecutablePath }",
      "    $cmd = $c.CommandLine; $ppid = $c.ParentProcessId",
      "    if ($c.CreationDate) { $st = ([datetime]$c.CreationDate).ToUniversalTime().ToString('o') }",
      "  }",
      "  if (-not $st) { try { $st = $p.StartTime.ToUniversalTime().ToString('o') } catch { if (-not $err) { $err = 'access_denied' } } }",
      "  @{ pid = $p.Id; ppid = $ppid; name = $p.ProcessName; executablePath = $exe; commandLine = $cmd; user = $usr; cpuPercent = 0; memPercent = 0; memoryBytes = [int64]$p.WorkingSet64; startTime = $st; hasWindow = ([int64]$p.MainWindowHandle -ne 0); responding = $p.Responding; accessError = $err }",
      "})",
      "$out | ConvertTo-Json -Depth 4 -Compress"
    ].join("\n");
    try {
      const out = await runCommand("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", psScript]);
      list = parseWindowsDetailedProcesses(out);
    } catch {
      // Fallback to lighter native provider if CIM is restricted
      const basic = await getNativeProvider().getProcesses();
      list = (Array.isArray(basic) ? basic : []).map((p) => {
        const entry = {
          pid: Number(p.pid),
          ppid: p.ppid ?? null,
          name: String(p.name ?? ""),
          executablePath: null,
          commandLine: null,
          args: [],
          user: p.user ?? null,
          cpuPercent: Number(p.cpuPercent ?? 0),
          memPercent: Number(p.memPercent ?? 0),
          memoryBytes: Number(p.memoryBytes ?? 0),
          startTime: null,
          status: normalizeProcessStatus(String(p.state ?? "")),
          state: String(p.state ?? ""),
          cwd: null,
          hasWindow: false,
          accessError: "limited_details"
        };
        entry.isApplication = isApplicationProcess(entry);
        return entry;
      });
    }
  } else if (platform === "linux" || platform === "darwin") {
    const out = await runCommand("ps", [
      "-eo",
      "pid=,ppid=,pcpu=,pmem=,rss=,stat=,user=,etimes=,comm=,args="
    ]);
    list = parsePosixDetailedProcesses(out);

    if (platform === "linux") {
      // Enrich matching processes in bounded batches to avoid excessive I/O
      const filteredFirst = filterProcesses(list, { ...options, limit: undefined });
      await Promise.all(filteredFirst.slice(0, 200).map((p) => enrichLinuxProcRecord(p, includeCwd)));
      return filterProcesses(filteredFirst, options);
    }

    if (platform === "darwin" && includeCwd) {
      try {
        const lsofOut = await runCommand("lsof", ["-a", "-d", "cwd", "-F", "pn"], { timeout: 4000 });
        /** @type {Map<number, string>} */
        const cwdByPid = new Map();
        let currentPid = 0;
        for (const line of lsofOut.split(/\r?\n/)) {
          if (line.startsWith("p")) currentPid = Number(line.slice(1));
          else if (line.startsWith("n") && currentPid > 0) cwdByPid.set(currentPid, line.slice(1));
        }
        for (const p of list) {
          const found = cwdByPid.get(Number(p.pid));
          if (found) p.cwd = found;
        }
      } catch {
        // Best-effort cwd lookup; ignore permission/timeout failures
      }
    }
  } else {
    throw new Error(`Detailed process inspection is not supported on platform: ${platform}`);
  }

  return filterProcesses(list, options);
}

/**
 * Retrieve user-facing running applications only.
 * @param {Omit<Parameters<typeof getDetailedProcesses>[0], "type">} [options]
 */
export async function getRunningApplications(options = {}) {
  return getDetailedProcesses({ ...options, type: "apps" });
}

/**
 * Retrieve background processes, services, and daemons only.
 * @param {Omit<Parameters<typeof getDetailedProcesses>[0], "type">} [options]
 */
export async function getBackgroundProcesses(options = {}) {
  return getDetailedProcesses({ ...options, type: "background" });
}

/**
 * Detect process lifecycle changes between two process snapshots (`started`, `stopped`, `changed`).
 * @param {Array<Record<string, unknown>>} before
 * @param {Array<Record<string, unknown>>} after
 */
export function detectProcessChanges(before, after) {
  const prevList = Array.isArray(before) ? before : [];
  const nextList = Array.isArray(after) ? after : [];
  /** @type {Map<number, Record<string, unknown>>} */
  const prevByPid = new Map(prevList.map((p) => [Number(p.pid), p]));
  /** @type {Map<number, Record<string, unknown>>} */
  const nextByPid = new Map(nextList.map((p) => [Number(p.pid), p]));

  /** @type {Array<Record<string, unknown>>} */
  const started = [];
  /** @type {Array<Record<string, unknown>>} */
  const stopped = [];
  /** @type {Array<{ pid: number, name: string, beforeStatus: unknown, afterStatus: unknown, cpuDelta: number, memoryDeltaBytes: number }>} */
  const statusChanged = [];

  for (const [pid, proc] of nextByPid) {
    const prev = prevByPid.get(pid);
    if (!prev) {
      started.push(proc);
    } else if (prev.status !== proc.status) {
      statusChanged.push({
        pid,
        name: String(proc.name ?? ""),
        beforeStatus: prev.status,
        afterStatus: proc.status,
        cpuDelta: Number((Number(proc.cpuPercent ?? 0) - Number(prev.cpuPercent ?? 0)).toFixed(2)),
        memoryDeltaBytes: Number(proc.memoryBytes ?? 0) - Number(prev.memoryBytes ?? 0)
      });
    }
  }

  for (const [pid, proc] of prevByPid) {
    if (!nextByPid.has(pid)) {
      stopped.push(proc);
    }
  }

  return {
    changed: started.length > 0 || stopped.length > 0 || statusChanged.length > 0,
    started,
    stopped,
    statusChanged,
    summary: {
      startedCount: started.length,
      stoppedCount: stopped.length,
      statusChangedCount: statusChanged.length
    },
    metadata: {
      comparedAt: new Date().toISOString()
    }
  };
}

/**
 * Create a function-based EventEmitter monitor that polls running processes and emits
 * `started`, `processes`, `changes` (when processes start/stop/change status), `error`, and `stopped`.
 *
 * @param {{
 *   interval?: number,
 *   type?: "all" | "apps" | "background",
 *   name?: string,
 *   pid?: number,
 *   pids?: readonly number[],
 *   sortBy?: "cpu" | "memory" | "pid" | "name",
 *   limit?: number,
 *   includeCwd?: boolean
 * }} [options]
 */
export function createProcessMonitor(options = {}) {
  const { interval = 3000, ...queryOptions } = options;
  if (!Number.isFinite(interval) || interval < 1000) {
    throw new RangeError("Process monitoring interval must be at least 1000ms.");
  }

  const emitter = new EventEmitter();
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let timer;
  let running = false;
  let inFlight = false;
  /** @type {Array<Record<string, unknown>> | null} */
  let previous = null;

  /**
   * Poll processes once, emit `processes`, and emit `changes` when diffs are detected.
   */
  async function tick() {
    if (!running || inFlight) return;
    inFlight = true;
    try {
      const current = await getDetailedProcesses(queryOptions);
      if (!running) return;
      emitter.emit("processes", current);
      if (previous !== null) {
        const diff = detectProcessChanges(previous, current);
        if (diff.changed) {
          emitter.emit("changes", diff);
        }
      }
      previous = current;
    } catch (error) {
      if (running) emitter.emit("error", error);
    } finally {
      inFlight = false;
    }
  }

  /**
   * Start polling running processes on the configured interval.
   */
  function start() {
    if (running) return monitor;
    running = true;
    void tick();
    timer = setInterval(() => void tick(), interval);
    timer.unref?.();
    emitter.emit("started", { interval });
    return monitor;
  }

  /**
   * Stop polling and reset the previous baseline snapshot.
   */
  function stop() {
    if (timer) clearInterval(timer);
    timer = undefined;
    const wasRunning = running;
    running = false;
    previous = null;
    if (wasRunning) emitter.emit("stopped");
    return monitor;
  }

  /**
   * Stop monitoring and remove all event listeners.
   */
  function dispose() {
    stop();
    emitter.removeAllListeners();
  }

  const monitor = Object.defineProperties(emitter, {
    running: { get: () => running, enumerable: true },
    start: { value: start, enumerable: true },
    stop: { value: stop, enumerable: true },
    dispose: { value: dispose, enumerable: true }
  });

  return monitor;
}
