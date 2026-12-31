import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import {
  createGoSeek,
  createGoSeekMonitor,
  checkHttpConnectivity,
  checkTcpConnectivity,
  getAdvancedNetworkInfo,
  getBatteryInfo,
  getEnvironmentInfo,
  getTlsCertificate,
  getTopProcesses,
  redactSnapshot
} from "./index.js";

const HELP_TEXT = `go-seek — Zero-dependency system, hardware & network diagnostics

Usage:
  go-seek <command> [options]

Commands:
  snapshot             Collect host snapshot sections
  metrics              Show live CPU, memory, temp, disk I/O & network metrics
  network              Collect advanced network info (gateway, Wi-Fi, proxy, VPN, etc.)
  battery              Show battery and AC power status
  env                  Detect container, WSL, VM/hypervisor, CI & runtime info
  processes            List top processes by CPU or memory usage
  tls <host>           Inspect remote TLS/SSL certificate details
  check <target>       Check HTTP(S) URL or host:port TCP reachability

Options:
  --sections <list>    Comma-separated snapshot sections (e.g. system,cpu,memory)
  --mode <mode>        Network mode: basic | advanced (default: basic)
  --watch              Stream metrics continuously (for metrics command)
  --interval <ms>      Polling interval in ms (default: 2000, min: 500)
  --sort <field>       Process sort field: cpu | memory (default: cpu)
  --limit <n>          Maximum processes to return (default: 10)
  --port <n>           Port for tls command (default: 443)
  --timeout <ms>       Network/TLS timeout in ms (default: 5000)
  --redact             Mask sensitive identifiers (IPs, MACs, serials, hostnames)
  --json               Print formatted JSON output
  -v, --version        Show package version
  -h, --help           Show this help message
`;

async function readPackageVersion() {
  const pkgUrl = new URL("../package.json", import.meta.url);
  const pkg = JSON.parse(await readFile(pkgUrl, "utf8"));
  return String(pkg.version ?? "unknown");
}

/**
 * Print a value to stdout (JSON always clean and formatted).
 * @param {{ write: (chunk: string) => unknown }} out
 * @param {unknown} data
 */
function writeJson(out, data) {
  out.write(`${JSON.stringify(data, null, 2)}\n`);
}

/**
 * Run the Go-Seek CLI with the provided argv slice.
 * Returns an exit code (0 on success, 1 on error).
 * @param {string[]} argv
 * @param {{
 *   stdout?: { write: (chunk: string) => unknown },
 *   stderr?: { write: (chunk: string) => unknown }
 * }} [io]
 * @returns {Promise<number>}
 */
export async function runCli(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;

  /** @type {ReturnType<typeof parseArgs>} */
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        sections: { type: "string" },
        mode: { type: "string", default: "basic" },
        watch: { type: "boolean", default: false },
        interval: { type: "string", default: "2000" },
        sort: { type: "string", default: "cpu" },
        limit: { type: "string", default: "10" },
        port: { type: "string", default: "443" },
        timeout: { type: "string", default: "5000" },
        redact: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        version: { type: "boolean", short: "v", default: false },
        help: { type: "boolean", short: "h", default: false }
      }
    });
  } catch (error) {
    stderr.write(`Error: ${error instanceof Error ? error.message : String(error)}\n`);
    stderr.write("Run `go-seek --help` for usage.\n");
    return 1;
  }

  const { values, positionals } = parsed;

  if (values.help) {
    stdout.write(HELP_TEXT);
    return 0;
  }
  if (values.version) {
    stdout.write(`${await readPackageVersion()}\n`);
    return 0;
  }

  const command = positionals[0];
  if (!command) {
    stdout.write(HELP_TEXT);
    return 0;
  }

  const maybeRedact = (/** @type {unknown} */ payload) =>
    values.redact ? redactSnapshot(payload) : payload;

  try {
    switch (command) {
      case "snapshot": {
        const client = createGoSeek();
        try {
          const sections = typeof values.sections === "string" && values.sections.trim()
            ? values.sections.split(",").map((s) => s.trim()).filter(Boolean)
            : undefined;
          const snap = await client.getSnapshot({
            sections,
            redact: Boolean(values.redact)
          });
          writeJson(stdout, snap);
          return 0;
        } finally {
          client.dispose();
        }
      }

      case "metrics": {
        if (!values.watch) {
          const client = createGoSeek();
          try {
            const metrics = await client.getMetrics();
            writeJson(stdout, maybeRedact(metrics));
            return 0;
          } finally {
            client.dispose();
          }
        }

        const interval = Number(values.interval);
        const monitor = createGoSeekMonitor({ interval });
        await new Promise((resolve) => {
          const shutdown = () => {
            monitor.stop();
            monitor.dispose();
            process.off("SIGINT", shutdown);
            process.off("SIGTERM", shutdown);
            resolve(undefined);
          };
          process.once("SIGINT", shutdown);
          process.once("SIGTERM", shutdown);
          monitor.on("metrics", (sample) => {
            stdout.write(`${JSON.stringify(maybeRedact(sample))}\n`);
          });
          monitor.on("error", (err) => {
            stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
          });
          monitor.start();
        });
        return 0;
      }

      case "network": {
        const mode = /** @type {any} */ (values.mode);
        const report = await getAdvancedNetworkInfo({ mode });
        writeJson(stdout, maybeRedact(report));
        return 0;
      }

      case "battery": {
        const info = await getBatteryInfo();
        writeJson(stdout, maybeRedact(info));
        return 0;
      }

      case "env": {
        const info = await getEnvironmentInfo();
        writeJson(stdout, maybeRedact(info));
        return 0;
      }

      case "processes": {
        const sortBy = /** @type {any} */ (values.sort);
        const limit = Number(values.limit);
        const list = await getTopProcesses({ sortBy, limit });
        writeJson(stdout, maybeRedact(list));
        return 0;
      }

      case "tls": {
        const host = positionals[1];
        if (!host) {
          stderr.write("Error: `go-seek tls <host>` requires a hostname.\n");
          return 1;
        }
        const cert = await getTlsCertificate({
          host,
          port: Number(values.port),
          timeout: Number(values.timeout)
        });
        writeJson(stdout, maybeRedact(cert));
        return 0;
      }

      case "check": {
        const target = positionals[1];
        if (!target) {
          stderr.write("Error: `go-seek check <url-or-host:port>` requires a target.\n");
          return 1;
        }
        const timeout = Number(values.timeout);
        if (/^https?:\/\//i.test(target)) {
          const res = await checkHttpConnectivity({ url: target, timeout });
          writeJson(stdout, maybeRedact(res));
          return res.connected ? 0 : 1;
        }
        /** @type {string} */
        let host;
        /** @type {number} */
        let port;
        if (target.startsWith("[")) {
          const match = target.match(/^\[([^\]]+)\]:(\d+)$/);
          if (!match) {
            stderr.write("Error: Expected an http(s) URL, host:port, or [ipv6]:port target.\n");
            return 1;
          }
          host = match[1];
          port = Number(match[2]);
        } else {
          if ((target.match(/:/g)?.length ?? 0) !== 1) {
            stderr.write("Error: Expected an http(s) URL, host:port, or [ipv6]:port target.\n");
            return 1;
          }
          const idx = target.indexOf(":");
          host = target.slice(0, idx);
          port = Number(target.slice(idx + 1));
        }
        const res = await checkTcpConnectivity({ host, port, timeout });
        writeJson(stdout, maybeRedact(res));
        return res.connected ? 0 : 1;
      }

      default:
        stderr.write(`Error: Unknown command "${command}".\n`);
        stderr.write("Run `go-seek --help` for usage.\n");
        return 1;
    }
  } catch (error) {
    stderr.write(`Error: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}
