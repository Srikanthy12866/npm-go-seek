import { runCommand } from "./native/helpers.js";

/** @type {ReadonlyArray<{ id: string, label: string, command: string, args: string[] }>} */
export const DEFAULT_RUNTIMES = Object.freeze([
  { id: "node", label: "Node.js", command: "node", args: ["--version"] },
  { id: "npm", label: "npm", command: process.platform === "win32" ? "npm.cmd" : "npm", args: ["--version"] },
  { id: "pnpm", label: "pnpm", command: process.platform === "win32" ? "pnpm.cmd" : "pnpm", args: ["--version"] },
  { id: "yarn", label: "Yarn", command: process.platform === "win32" ? "yarn.cmd" : "yarn", args: ["--version"] },
  { id: "bun", label: "Bun", command: "bun", args: ["--version"] },
  { id: "deno", label: "Deno", command: "deno", args: ["--version"] },
  { id: "python", label: "Python", command: process.platform === "win32" ? "python" : "python3", args: ["--version"] },
  { id: "git", label: "Git", command: "git", args: ["--version"] },
  { id: "docker", label: "Docker", command: "docker", args: ["--version"] },
  { id: "java", label: "Java", command: "java", args: ["-version"] },
  { id: "go", label: "Go", command: "go", args: ["version"] },
  { id: "rustc", label: "Rust", command: "rustc", args: ["--version"] }
]);

/**
 * Extract a clean semantic/numeric version string from arbitrary CLI version output.
 * @param {string} raw
 * @returns {string | null}
 */
export function parseVersionString(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const match = text.match(/(\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?)/);
  return match ? match[1] : text.split(/\r?\n/)[0].trim();
}

/**
 * Detect installed developer runtimes and toolchains in parallel with short timeouts.
 * Never throws when a tool is missing; unavailable tools report `{ available: false }`.
 * @param {{
 *   tools?: ReadonlyArray<{ id: string, label?: string, command: string, args?: string[] }>,
 *   timeout?: number
 * }} [options]
 */
export async function getRuntimeVersions({ tools = DEFAULT_RUNTIMES, timeout = 3000 } = {}) {
  /** @type {Record<string, { label: string, command: string, available: boolean, version: string | null, raw?: string }>} */
  const runtimes = {};

  await Promise.all(
    tools.map(async (tool) => {
      const label = tool.label ?? tool.id;
      const args = tool.args ?? ["--version"];

      // Use built-in process.version directly for Node.js so it works instantaneously.
      if (tool.id === "node" && tool.command === "node") {
        runtimes[tool.id] = {
          label,
          command: tool.command,
          available: true,
          version: process.version.replace(/^v/, ""),
          raw: process.version
        };
        return;
      }

      try {
        const out = await runCommand(tool.command, args, { timeout });
        const firstLine = String(out ?? "").trim().split(/\r?\n/)[0] ?? "";
        runtimes[tool.id] = {
          label,
          command: tool.command,
          available: true,
          version: parseVersionString(firstLine),
          raw: firstLine
        };
      } catch {
        runtimes[tool.id] = {
          label,
          command: tool.command,
          available: false,
          version: null
        };
      }
    })
  );

  // Preserve deterministic tool ordering.
  /** @type {typeof runtimes} */
  const ordered = {};
  for (const tool of tools) {
    ordered[tool.id] = runtimes[tool.id];
  }

  return {
    runtimes: ordered,
    installedCount: Object.values(ordered).filter((r) => r.available).length,
    totalChecked: tools.length,
    metadata: { collectedAt: new Date().toISOString() }
  };
}
