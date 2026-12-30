import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createGoSeekError, isGoSeekError, asErrorInfo } from "./errors.js";

const execFileAsync = promisify(execFile);

const defaultDeps = {
  execFileAsync,
  runInteractive,
  isRoot: () => typeof process.getuid === "function" && process.getuid() === 0,
  isTTY: () => Boolean(process.stdin.isTTY)
};
let deps = { ...defaultDeps };

/**
 * Override internal elevated collector dependencies in unit tests.
 * @internal
 * @param {Partial<typeof defaultDeps>} [overrides]
 */
export function setElevatedDepsForTesting(overrides) {
  deps = overrides ? { ...defaultDeps, ...overrides } : { ...defaultDeps };
}

/**
 * Run a command with inherited stdio so interactive terminal prompts (e.g. sudo) work.
 * @param {string} command
 * @param {string[]} args
 * @param {number} timeout
 * @returns {Promise<void>}
 */
function runInteractive(command, args, timeout) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    const emitter = /** @type {{ once: (event: string, listener: (...args: any[]) => void) => unknown }} */ (
      /** @type {unknown} */ (child)
    );
    let settled = false;

    /** @param {Error} error */
    const fail = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    };

    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      fail(new Error(`Command timed out after ${timeout}ms`));
    }, timeout);
    timer.unref?.();

    emitter.once("error", (/** @type {Error} */ err) => {
      fail(err);
    });
    emitter.once("close", (/** @type {number | null} */ code) => {
      if (settled) return;
      if (code === 0) {
        settled = true;
        clearTimeout(timer);
        resolve();
        return;
      }
      const err = /** @type {Error & { code?: number }} */ (
        new Error(`${command} exited with code ${code}`)
      );
      err.code = code ?? undefined;
      fail(err);
    });
  });
}

export const ELEVATED_SECTIONS = Object.freeze([
  "system",
  "bios",
  "motherboard",
  "cpu",
  "memory",
  "gpu",
  "disks",
  "usb",
  "pci",
  "thermal"
]);

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_REASON = "Go-Seek needs administrator access once to read hardware and firmware details.";

/**
 * Escape a string for safe embedding inside a PowerShell single-quoted literal.
 * @param {string} value
 * @returns {string}
 */
function psQuote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

/**
 * Escape a string for safe embedding inside a POSIX shell single-quoted literal.
 * @param {string} value
 * @returns {string}
 */
function shQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

/**
 * Escape a string for safe embedding inside an AppleScript double-quoted string.
 * @param {string} value
 * @returns {string}
 */
function asQuote(value) {
  return `"${String(value).replace(/[\r\n]+/g, " ").replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

/**
 * Detect whether a command error indicates the user cancelled or was denied elevation.
 * @param {unknown} error
 * @returns {boolean}
 */
export function isPermissionDeniedError(error) {
  if (!error) return false;
  const err = /** @type {{ code?: string | number, message?: string, stderr?: string }} */ (error);
  const text = `${err.message ?? ""}\n${err.stderr ?? ""}`.toLowerCase();
  return (
    err.code === 126 ||
    err.code === 127 ||
    text.includes("canceled by the user") ||
    text.includes("cancelled by the user") ||
    text.includes("user canceled") ||
    text.includes("user cancelled") ||
    text.includes("error 1223") ||
    text.includes("not authorized") ||
    text.includes("permission denied") ||
    text.includes("a password is required") ||
    text.includes("authentication failed") ||
    text.includes("not in the sudoers file")
  );
}

/**
 * Build the PowerShell command that launches the elevated collection script via UAC.
 * Wraps scriptPath in embedded double quotes so Windows PowerShell 5.1's
 * `Start-Process -ArgumentList` preserves paths containing spaces.
 * @param {string} scriptPath
 * @returns {string}
 */
export function buildWindowsElevationCommand(scriptPath) {
  return [
    "$ErrorActionPreference = 'Stop'",
    `$p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList @('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File', ${psQuote(`"${scriptPath}"`)})`,
    "if ($p.ExitCode -ne 0) { exit $p.ExitCode }"
  ].join("; ");
}

/**
 * Build a read-only PowerShell collection script that writes JSON to outPath.
 * @param {string[]} sections
 * @param {string} outPath
 * @returns {string}
 */
export function buildWindowsScript(sections, outPath) {
  const sectionSet = new Set(sections);
  /** @type {string[]} */
  const blocks = [];

  /** @param {string} name @param {string} body */
  const addSection = (name, body) => {
    if (!sectionSet.has(name)) return;
    blocks.push(
      `try {\n  $data = & {\n${body}\n  }\n  $result[${psQuote(name)}] = @{ available = $true; data = $data }\n} catch {\n  $result[${psQuote(name)}] = @{ available = $false; error = $_.Exception.Message }\n}`
    );
  };

  addSection(
    "system",
    `    $os = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction Stop
    $cs = Get-CimInstance -ClassName Win32_ComputerSystem -ErrorAction Stop
    @{
      caption = $os.Caption
      version = $os.Version
      buildNumber = $os.BuildNumber
      osArchitecture = $os.OSArchitecture
      hostname = $os.CSName
      manufacturer = $cs.Manufacturer
      model = $cs.Model
      lastBootUpTime = $os.LastBootUpTime
    }`
  );

  addSection(
    "bios",
    `    Get-CimInstance -ClassName Win32_BIOS -ErrorAction Stop |
      Select-Object -First 1 Manufacturer, Name, SMBIOSBIOSVersion, SerialNumber, ReleaseDate`
  );

  addSection(
    "motherboard",
    `    Get-CimInstance -ClassName Win32_BaseBoard -ErrorAction Stop |
      Select-Object -First 1 Manufacturer, Product, Version, SerialNumber`
  );

  addSection(
    "cpu",
    `    @(Get-CimInstance -ClassName Win32_Processor -ErrorAction Stop |
      Select-Object Name, Manufacturer, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed, CurrentClockSpeed, ProcessorId)`
  );

  addSection(
    "memory",
    `    @(Get-CimInstance -ClassName Win32_PhysicalMemory -ErrorAction Stop |
      Select-Object Manufacturer, PartNumber, SerialNumber, Capacity, Speed, DeviceLocator)`
  );

  addSection(
    "gpu",
    `    @(Get-CimInstance -ClassName Win32_VideoController -ErrorAction Stop |
      Select-Object Name, AdapterCompatibility, DriverVersion, AdapterRAM, VideoProcessor, Status)`
  );

  addSection(
    "disks",
    `    @(Get-CimInstance -ClassName Win32_DiskDrive -ErrorAction Stop |
      Select-Object Model, Manufacturer, SerialNumber, Size, InterfaceType, MediaType)`
  );

  addSection(
    "usb",
    `    @(Get-PnpDevice -Class USB -Status OK -ErrorAction Stop |
      Select-Object FriendlyName, Manufacturer, InstanceId, Status)`
  );

  addSection(
    "pci",
    `    @(Get-PnpDevice -PresentOnly -ErrorAction Stop |
      Where-Object { $_.InstanceId -like 'PCI*' } |
      Select-Object FriendlyName, Class, Manufacturer, InstanceId, Status)`
  );

  addSection(
    "thermal",
    `    $zones = @(Get-CimInstance -Namespace root/WMI -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop)
    @($zones | ForEach-Object {
      @{
        instanceName = $_.InstanceName
        temperatureC = [math]::Round((($_.CurrentTemperature / 10) - 273.15), 2)
      }
    })`
  );

  return [
    "$ErrorActionPreference = 'Stop'",
    "$result = @{}",
    ...blocks,
    "$json = $result | ConvertTo-Json -Depth 6 -Compress",
    `[System.IO.File]::WriteAllText(${psQuote(outPath)}, $json, [System.Text.UTF8Encoding]::new($false))`
  ].join("\n\n");
}

/**
 * Build a read-only POSIX shell script writing boundary-delimited sections to outPath.
 * @param {"linux" | "darwin"} platform
 * @param {string[]} sections
 * @param {string} outPath
 * @param {string} boundary
 * @returns {string}
 */
export function buildPosixScript(platform, sections, outPath, boundary) {
  const sectionSet = new Set(sections);
  const lines = [
    "#!/bin/sh",
    `OUT=${shQuote(outPath)}`,
    ": > \"$OUT\"",
    "emit() {",
    `  printf '\\n${boundary}:%s\\n' "$1" >> "$OUT"`,
    "  shift",
    "  \"$@\" >> \"$OUT\" 2>&1 || printf '__GOSEEK_ERR__\\n' >> \"$OUT\"",
    "}"
  ];

  const has = (/** @type {string} */ s) => sectionSet.has(s);

  if (platform === "linux") {
    if (has("system")) {
      lines.push("emit system sh -c 'cat /etc/os-release 2>/dev/null; printf \"\\nuname=%s\\n\" \"$(uname -a)\"'");
    }
    if (has("bios")) {
      lines.push(
        "emit bios sh -c 'for f in bios_vendor bios_version bios_date bios_release; do if [ -r /sys/class/dmi/id/$f ]; then printf \"%s=%s\\n\" \"$f\" \"$(cat /sys/class/dmi/id/$f)\"; fi; done'"
      );
    }
    if (has("motherboard")) {
      lines.push(
        "emit motherboard sh -c 'for f in board_vendor board_name board_version board_serial board_asset_tag product_name product_serial product_uuid; do if [ -r /sys/class/dmi/id/$f ]; then printf \"%s=%s\\n\" \"$f\" \"$(cat /sys/class/dmi/id/$f)\"; fi; done'"
      );
    }
    if (has("cpu")) {
      lines.push("emit cpu sh -c 'cat /proc/cpuinfo'");
    }
    if (has("memory")) {
      lines.push("emit memory sh -c 'if command -v dmidecode >/dev/null 2>&1; then dmidecode -t memory; else cat /proc/meminfo; fi'");
    }
    if (has("gpu")) {
      lines.push(
        "emit gpu sh -c 'if command -v lspci >/dev/null 2>&1; then lspci -mm | grep -Ei \"vga|3d|display\"; else for d in /sys/bus/pci/devices/*; do c=$(cat \"$d/class\" 2>/dev/null); case \"$c\" in 0x03*) printf \"%s vendor=%s device=%s class=%s\\n\" \"$(basename \"$d\")\" \"$(cat \"$d/vendor\" 2>/dev/null)\" \"$(cat \"$d/device\" 2>/dev/null)\" \"$c\";; esac; done; fi'"
      );
    }
    if (has("disks")) {
      lines.push(
        "emit disks sh -c 'if command -v lsblk >/dev/null 2>&1; then lsblk -J -o NAME,SIZE,MODEL,SERIAL,TYPE,MOUNTPOINT,TRAN; else for b in /sys/block/*; do if [ -e \"$b\" ]; then printf \"%s size_sectors=%s rotational=%s model=%s\\n\" \"$(basename \"$b\")\" \"$(cat \"$b/size\" 2>/dev/null)\" \"$(cat \"$b/queue/rotational\" 2>/dev/null)\" \"$(tr -d \"\\n\" < \"$b/device/model\" 2>/dev/null)\"; fi; done; cat /proc/partitions 2>/dev/null || true; fi'"
      );
    }
    if (has("usb")) {
      lines.push(
        "emit usb sh -c 'if command -v lsusb >/dev/null 2>&1; then lsusb; else for d in /sys/bus/usb/devices/*; do if [ -r \"$d/idVendor\" ]; then printf \"%s id=%s:%s manufacturer=%s product=%s\\n\" \"$(basename \"$d\")\" \"$(cat \"$d/idVendor\" 2>/dev/null)\" \"$(cat \"$d/idProduct\" 2>/dev/null)\" \"$(cat \"$d/manufacturer\" 2>/dev/null)\" \"$(cat \"$d/product\" 2>/dev/null)\"; fi; done; fi'"
      );
    }
    if (has("pci")) {
      lines.push(
        "emit pci sh -c 'if command -v lspci >/dev/null 2>&1; then lspci -mm; else for d in /sys/bus/pci/devices/*; do if [ -r \"$d/vendor\" ]; then printf \"%s vendor=%s device=%s class=%s\\n\" \"$(basename \"$d\")\" \"$(cat \"$d/vendor\" 2>/dev/null)\" \"$(cat \"$d/device\" 2>/dev/null)\" \"$(cat \"$d/class\" 2>/dev/null)\"; fi; done; fi'"
      );
    }
    if (has("thermal")) {
      lines.push(
        "emit thermal sh -c 'for z in /sys/class/thermal/thermal_zone*; do if [ -r \"$z/temp\" ]; then printf \"%s=%s\\n\" \"$(cat \"$z/type\" 2>/dev/null || basename \"$z\")\" \"$(cat \"$z/temp\")\"; fi; done; for h in /sys/class/hwmon/hwmon*/temp*_input; do [ -r \"$h\" ] || continue; lbl=\"${h%_input}_label\"; name=\"$(cat \"$lbl\" 2>/dev/null || basename \"${h%_input}\")\"; printf \"%s/%s=%s\\n\" \"$(cat \"$(dirname \"$h\")/name\" 2>/dev/null || basename \"$(dirname \"$h\")\")\" \"$name\" \"$(cat \"$h\")\"; done'"
      );
    }
  } else {
    if (has("system")) {
      lines.push(
        "emit system sh -c 'printf \"productName=%s\\nproductVersion=%s\\nbuildVersion=%s\\nmodel=%s\\n\" \"$(sw_vers -productName 2>/dev/null)\" \"$(sw_vers -productVersion 2>/dev/null)\" \"$(sw_vers -buildVersion 2>/dev/null)\" \"$(sysctl -n hw.model 2>/dev/null)\"'"
      );
    }
    if (has("bios") || has("motherboard")) {
      const target = has("bios") ? "bios" : "motherboard";
      lines.push(`emit ${target} system_profiler SPHardwareDataType -json`);
    }
    if (has("cpu")) {
      lines.push(
        "emit cpu sh -c 'printf \"brand=%s\\nphysicalCores=%s\\nlogicalCores=%s\\n\" \"$(sysctl -n machdep.cpu.brand_string 2>/dev/null)\" \"$(sysctl -n hw.physicalcpu 2>/dev/null)\" \"$(sysctl -n hw.logicalcpu 2>/dev/null)\"'"
      );
    }
    if (has("memory")) lines.push("emit memory system_profiler SPMemoryDataType -json");
    if (has("gpu")) lines.push("emit gpu system_profiler SPDisplaysDataType -json");
    if (has("disks")) lines.push("emit disks system_profiler SPStorageDataType -json");
    if (has("usb")) lines.push("emit usb system_profiler SPUSBDataType -json");
    if (has("pci")) lines.push("emit pci system_profiler SPPCIDataType -json");
    if (has("thermal")) {
      lines.push("emit thermal sh -c 'powermetrics -n 1 -i 200 --samplers thermal 2>/dev/null'");
    }
  }

  return lines.join("\n") + "\n";
}

/**
 * Parse key=value lines into a plain object.
 * @param {string} text
 * @returns {Record<string, string>}
 */
function parseKeyValues(text) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf("=");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^"(.*)"$/, "$1");
    if (key) out[key] = val;
  }
  return out;
}

/**
 * Parse boundary-delimited POSIX script output into snapshot section objects.
 * @param {string} raw
 * @param {string} boundary
 * @param {string[]} sections
 * @param {"linux" | "darwin"} platform
 * @returns {Record<string, { available: boolean, data?: unknown, error?: string }>}
 */
export function parsePosixOutput(raw, boundary, sections, platform) {
  /** @type {Map<string, string>} */
  const buckets = new Map();
  const marker = `${boundary}:`;
  const parts = raw.split(marker);
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i];
    const nl = part.indexOf("\n");
    if (nl === -1) continue;
    const name = part.slice(0, nl).trim();
    const body = part.slice(nl + 1).trim();
    buckets.set(name, body);
  }

  /** @type {Record<string, { available: boolean, data?: unknown, error?: string }>} */
  const snapshot = {};

  for (const name of sections) {
    let body = buckets.get(name);
    if (platform === "darwin" && body === undefined && (name === "bios" || name === "motherboard")) {
      body = buckets.get(name === "bios" ? "motherboard" : "bios");
    }

    if (body === undefined || body === "" || body.endsWith("__GOSEEK_ERR__")) {
      snapshot[name] = {
        available: false,
        error: body ? body.replace("__GOSEEK_ERR__", "").trim() || "Section unavailable." : "Section unavailable."
      };
      continue;
    }

    if (body.startsWith("{") || body.startsWith("[")) {
      try {
        snapshot[name] = { available: true, data: JSON.parse(body) };
        continue;
      } catch {
        // Fall through to raw text
      }
    }

    if (
      (platform === "linux" && (name === "system" || name === "bios" || name === "motherboard" || name === "thermal")) ||
      (platform === "darwin" && (name === "system" || name === "cpu"))
    ) {
      snapshot[name] = { available: true, data: parseKeyValues(body) };
    } else {
      snapshot[name] = { available: true, data: body };
    }
  }

  return snapshot;
}

/**
 * Check if the current Windows process already holds Administrator privileges.
 * @param {number} timeout
 * @returns {Promise<boolean>}
 */
async function isWindowsAdmin(timeout) {
  try {
    const { stdout } = await deps.execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)"
      ],
      { timeout: Math.min(timeout, 10_000), windowsHide: true }
    );
    return stdout.trim().toLowerCase() === "true";
  } catch {
    return false;
  }
}

/**
 * Collect hardware/firmware/system info using an opt-in OS elevation prompt.
 * Never stores credentials or modifies system permissions.
 *
 * @param {object} [options]
 * @param {readonly string[]} [options.sections]
 * @param {() => boolean | Promise<boolean>} [options.confirm] Optional consent callback invoked before requesting OS elevation.
 * @param {string} [options.reason] Prompt message shown by OS dialogs that support custom text (e.g. macOS).
 * @param {number} [options.timeout] Timeout in milliseconds for the elevated collection command.
 * @returns {Promise<Record<string, unknown>>}
 */
export async function collectElevatedSnapshot({
  sections = ELEVATED_SECTIONS,
  confirm,
  reason = DEFAULT_REASON,
  timeout = DEFAULT_TIMEOUT_MS
} = {}) {
  const platform = process.platform;
  if (platform !== "win32" && platform !== "darwin" && platform !== "linux") {
    throw createGoSeekError(`Elevated collection is not supported on platform: ${platform}`, {
      code: "UNSUPPORTED_PLATFORM"
    });
  }

  const selected = [...new Set(sections)].filter((name) => ELEVATED_SECTIONS.includes(name));
  if (selected.length === 0) {
    throw new TypeError("No valid sections specified for elevated snapshot.");
  }

  if (typeof confirm === "function") {
    const approved = await confirm();
    if (!approved) {
      throw createGoSeekError("User declined elevated hardware access.", {
        code: "PERMISSION_DENIED"
      });
    }
  }

  const workDir = await mkdtemp(join(tmpdir(), "go-seek-elevated-"));
  const outPath = join(workDir, "result.out");

  try {
    /** @type {Record<string, { available: boolean, data?: unknown, error?: string }>} */
    let sectionResults;

    if (platform === "win32") {
      const scriptPath = join(workDir, "collect.ps1");
      await writeFile(scriptPath, buildWindowsScript(selected, outPath), "utf8");

      const alreadyAdmin = await isWindowsAdmin(timeout);
      if (alreadyAdmin) {
        await deps.execFileAsync(
          "powershell.exe",
          ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
          { timeout, windowsHide: true }
        );
      } else {
        const launch = buildWindowsElevationCommand(scriptPath);

        await deps.execFileAsync(
          "powershell.exe",
          ["-NoProfile", "-NonInteractive", "-Command", launch],
          { timeout, windowsHide: true }
        );
      }

      const raw = await readFile(outPath, "utf8");
      const parsed = JSON.parse(raw);
      sectionResults = {};
      for (const name of selected) {
        const entry = parsed?.[name];
        if (entry && typeof entry === "object" && "available" in entry) {
          sectionResults[name] = entry;
        } else {
          sectionResults[name] = asErrorInfo("Section did not return a result.");
        }
      }
    } else {
      const boundary = `GOSEEK_${randomUUID().replaceAll("-", "")}`;
      const scriptPath = join(workDir, "collect.sh");
      await writeFile(outPath, "", { encoding: "utf8", mode: 0o600 });
      await writeFile(scriptPath, buildPosixScript(platform, selected, outPath, boundary), {
        encoding: "utf8",
        mode: 0o700
      });

      const alreadyRoot = deps.isRoot();
      if (alreadyRoot) {
        await deps.execFileAsync("/bin/sh", [scriptPath], { timeout });
      } else if (platform === "darwin") {
        const cmd = `do shell script ${asQuote(`/bin/sh ${shQuote(scriptPath)}`)} with administrator privileges with prompt ${asQuote(reason)}`;
        await deps.execFileAsync("osascript", ["-e", cmd], { timeout });
      } else {
        const hasGui = Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
        const runSudo = () =>
          deps.isTTY()
            ? deps.runInteractive("sudo", ["/bin/sh", scriptPath], timeout)
            : deps.execFileAsync("sudo", ["-n", "/bin/sh", scriptPath], { timeout });

        if (hasGui) {
          try {
            await deps.execFileAsync("pkexec", ["/bin/sh", scriptPath], { timeout });
          } catch (error) {
            if (isPermissionDeniedError(error)) throw error;
            await runSudo();
          }
        } else {
          await runSudo();
        }
      }

      const raw = await readFile(outPath, "utf8");
      sectionResults = parsePosixOutput(raw, boundary, selected, platform);
    }

    return {
      ...sectionResults,
      metadata: {
        collectedAt: new Date().toISOString(),
        runtime: process.versions?.electron ? "electron" : "node",
        platform,
        architecture: process.arch,
        elevated: true
      }
    };
  } catch (error) {
    if (isGoSeekError(error)) throw error;
    if (isPermissionDeniedError(error)) {
      throw createGoSeekError("Elevated access was denied, cancelled, or unavailable for this user.", {
        code: "PERMISSION_DENIED",
        cause: error
      });
    }
    throw createGoSeekError(
      `Failed to collect elevated snapshot: ${error instanceof Error ? error.message : String(error)}`,
      { code: "ELEVATED_COLLECTION_FAILED", cause: error }
    );
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}
