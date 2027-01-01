import { getNativeProvider } from "./native/index.js";
import { runCommand, toArray } from "./native/helpers.js";

/**
 * Parse `pactl list short sinks/sources` output into audio device records on Linux.
 * @param {string} text
 * @param {"output" | "input"} direction
 */
export function parsePactlDevices(text, direction) {
  /** @type {Array<{ id: string, name: string, direction: "output" | "input", driver: string, state: string }>} */
  const devices = [];
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = line.split(/\t+/);
    if (cols.length < 2) continue;
    devices.push({
      id: cols[0],
      name: cols[1],
      direction,
      driver: cols[2] ?? "",
      state: cols[cols.length - 1] ?? ""
    });
  }
  return devices;
}

/**
 * Parse Windows PnP audio endpoints from PowerShell JSON output.
 * @param {string} jsonText
 */
export function parseWindowsAudioDevices(jsonText) {
  if (!jsonText || !jsonText.trim()) return [];
  const rows = toArray(JSON.parse(jsonText));
  return rows
    .filter((r) => r && (r.FriendlyName || r.Name))
    .map((r) => {
      const name = String(r.FriendlyName ?? r.Name);
      const isInput = /mic|input|headset mic|line in/i.test(name);
      return {
        name,
        status: String(r.Status ?? "OK"),
        direction: isInput ? "input" : "output",
        id: String(r.InstanceId ?? "")
      };
    });
}

/**
 * Parse macOS `system_profiler SPAudioDataType -json` output into audio device records.
 * @param {string} jsonText
 */
export function parseMacOsAudioDevices(jsonText) {
  if (!jsonText || !jsonText.trim()) return [];
  const parsed = JSON.parse(jsonText);
  /** @type {Array<Record<string, unknown>>} */
  const items = toArray(parsed?.SPAudioDataType?.[0]?._items ?? parsed?.SPAudioDataType);
  return items
    .filter((d) => d && d._name)
    .map((d) => ({
      name: String(d._name),
      direction: d.coreaudio_device_input && !d.coreaudio_device_output
        ? "input"
        : d.coreaudio_device_output && !d.coreaudio_device_input
        ? "output"
        : "duplex",
      manufacturer: String(d.coreaudio_device_manufacturer ?? ""),
      sampleRate: Number(d.coreaudio_device_srate ?? 0) || null
    }));
}

/**
 * Collect connected displays/monitors (reusing native GPU display inventory) and audio devices.
 */
export async function getAudioAndDisplays() {
  const native = getNativeProvider();
  const platform = process.platform;

  let displays = [];
  try {
    const gpu = await native.getGpuInfo();
    displays = Array.isArray(gpu?.displays) ? gpu.displays : [];
  } catch {
    displays = [];
  }

  /** @type {Array<Record<string, unknown>>} */
  let audio = [];
  try {
    if (platform === "win32") {
      const out = await runCommand("powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; Get-PnpDevice -Class AudioEndpoint -Status OK -ErrorAction SilentlyContinue | Select-Object FriendlyName, Status, InstanceId | ConvertTo-Json -Depth 3 -Compress"
      ]);
      audio = parseWindowsAudioDevices(out);
    } else if (platform === "linux") {
      const [sinks, sources] = await Promise.all([
        runCommand("pactl", ["list", "short", "sinks"]).catch(() => ""),
        runCommand("pactl", ["list", "short", "sources"]).catch(() => "")
      ]);
      audio = [
        ...parsePactlDevices(sinks, "output"),
        ...parsePactlDevices(sources, "input")
      ];
    } else if (platform === "darwin") {
      const out = await runCommand("system_profiler", ["SPAudioDataType", "-json"]);
      audio = parseMacOsAudioDevices(out);
    }
  } catch {
    audio = [];
  }

  return {
    displays,
    audio,
    metadata: {
      platform,
      collectedAt: new Date().toISOString()
    }
  };
}

/**
 * Focused alias returning connected monitors/displays and count.
 */
export async function getMonitors() {
  const { displays, metadata } = await getAudioAndDisplays();
  return {
    count: displays.length,
    displays,
    metadata
  };
}
