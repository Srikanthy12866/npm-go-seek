import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import {
  createGoSeek,
  createGoSeekMonitor,
  createProcessMonitor,
  checkHttpConnectivity,
  checkTcpConnectivity,
  diffSnapshots,
  doctor,
  exportReport,
  getAdvancedNetworkInfo,
  getAudioAndDisplays,
  getBatteryInfo,
  getDetailedProcesses,
  getDnsRecords,
  getEnvironmentInfo,
  getPublicIp,
  getPublicNetworkInfo,
  getRuntimeVersions,
  getServices,
  getTlsCertificate,
  getTopProcesses,
  lookupDns,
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
  processes            List/filter running processes (supports --type, --name, --pid, --watch)
  apps                 List user-facing running applications only
  background           List background processes and daemons only
  services             List OS services / daemons and their status
  runtimes             Detect installed dev runtime / toolchain versions
  displays             List connected displays and audio endpoints (alias: audio)
  doctor               Run one-call host & optional network health checks
  diff <a> <b>         Compare two saved JSON snapshot files
  report               Export snapshot as Markdown, HTML, CSV, or JSON
  dns <host>           Resolve DNS addresses (or records with --records)
  public-ip            Look up public IPv4/IPv6 address (with --geo for details)
  tls <host>           Inspect remote TLS/SSL certificate details
  check <target>       Check HTTP(S) URL or host:port TCP reachability

Options:
  --sections <list>    Comma-separated snapshot sections (e.g. system,cpu,memory)
  --mode <mode>        Network mode: basic | advanced (default: basic)
  --watch              Stream metrics continuously (for metrics command)
  --interval <ms>      Polling interval in ms (default: 2000, min: 500)
  --sort <field>       Process sort field: cpu | memory | pid | name (default: cpu)
  --type <type>        Process type: all | apps | background (default: all)
  --name <text>        Filter processes by name, path, command line, or user
  --pid <n>            Filter processes by exact PID
  --limit <n>          Maximum processes/services to return (default: 10 for processes)
  --state <state>      Service filter: all | running | stopped | failed (default: all)
  --search <text>      Filter services by name or description
  --format <fmt>       Report format: markdown | html | csv | json (default: markdown)
  --records            Query full DNS resource records (for dns command)
  --geo                Include geolocation / ISP / ASN (for public-ip command)
  --dns <hosts>        Comma-separated hostnames to check in doctor
  --http <urls>        Comma-separated URLs to check in doctor
  --tcp <targets>      Comma-separated host:port targets to check in doctor
  --tls <hosts>        Comma-separated hostnames to inspect TLS expiry in doctor
  --port <n>           Port for tls command (default: 443)
  --timeout <ms>       Network/TLS timeout in ms (default: 5000)
  --redact             Mask sensitive identifiers (IPs, MACs, serials, hostnames)
  --json               Print formatted JSON output
  -v, --version        Show package version
  -h, --help           Show this help message
`;

/**
 * Read the package version string from `package.json`.
 */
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
 * Split a comma-separated CLI option string into trimmed non-empty entries.
 * @param {unknown} value
 * @returns {string[]}
 */
function splitCsv(value) {
  if (typeof value !== "string" || !value.trim()) return [];
  return value.split(",").map((s) => s.trim()).filter(Boolean);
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
        type: { type: "string", default: "all" },
        name: { type: "string", default: "" },
        pid: { type: "string" },
        limit: { type: "string" },
        state: { type: "string", default: "all" },
        search: { type: "string", default: "" },
        format: { type: "string", default: "markdown" },
        records: { type: "boolean", default: false },
        geo: { type: "boolean", default: false },
        dns: { type: "string" },
        http: { type: "string" },
        tcp: { type: "string" },
        tls: { type: "string" },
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
          const sections = splitCsv(values.sections);
          const snap = await client.getSnapshot({
            sections: sections.length > 0 ? sections : undefined,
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

      case "processes":
      case "apps":
      case "background": {
        const sortBy = /** @type {any} */ (values.sort);
        const type = command === "apps" ? "apps" : command === "background" ? "background" : /** @type {any} */ (values.type);
        const name = typeof values.name === "string" ? values.name : "";
        const pid = values.pid !== undefined ? Number(values.pid) : undefined;
        const limit = values.limit !== undefined ? Number(values.limit) : undefined;

        if (!values.watch) {
          const useDetailed = Boolean(name || pid !== undefined || type !== "all" || values.sort === "pid" || values.sort === "name");
          const list = useDetailed
            ? await getDetailedProcesses({ type, name, pid, sortBy, limit })
            : await getTopProcesses({ sortBy, limit: limit ?? 10 });
          writeJson(stdout, maybeRedact(list));
          return 0;
        }

        const interval = Math.max(1000, Number(values.interval));
        const pm = createProcessMonitor({ interval, type, name, pid, sortBy, limit });
        await new Promise((resolve) => {
          const shutdown = () => {
            pm.stop();
            pm.dispose();
            process.off("SIGINT", shutdown);
            process.off("SIGTERM", shutdown);
            resolve(undefined);
          };
          process.once("SIGINT", shutdown);
          process.once("SIGTERM", shutdown);
          pm.on("changes", (diff) => {
            stdout.write(`${JSON.stringify(maybeRedact(diff))}\n`);
          });
          pm.on("error", (err) => {
            stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
          });
          pm.start();
        });
        return 0;
      }

      case "services": {
        const state = /** @type {any} */ (values.state);
        const search = typeof values.search === "string" ? values.search : "";
        const limit = values.limit !== undefined ? Number(values.limit) : undefined;
        const list = await getServices({ state, search, limit });
        writeJson(stdout, maybeRedact(list));
        return 0;
      }

      case "runtimes": {
        const info = await getRuntimeVersions({ timeout: Number(values.timeout) });
        writeJson(stdout, maybeRedact(info));
        return 0;
      }

      case "displays":
      case "audio": {
        const info = await getAudioAndDisplays();
        writeJson(stdout, maybeRedact(info));
        return 0;
      }

      case "doctor": {
        const tcpTargets = splitCsv(values.tcp).map((entry) => {
          const idx = entry.lastIndexOf(":");
          if (idx <= 0) throw new Error(`Invalid --tcp target "${entry}" (expected host:port).`);
          return { host: entry.slice(0, idx), port: Number(entry.slice(idx + 1)) };
        });
        const report = await doctor({
          dnsHosts: splitCsv(values.dns),
          httpUrls: splitCsv(values.http),
          tcpTargets,
          tlsHosts: splitCsv(values.tls),
          timeout: Number(values.timeout)
        });
        writeJson(stdout, maybeRedact(report));
        return report.healthy ? 0 : 1;
      }

      case "diff": {
        const beforePath = positionals[1];
        const afterPath = positionals[2];
        if (!beforePath || !afterPath) {
          stderr.write("Error: `go-seek diff <before.json> <after.json>` requires two JSON file paths.\n");
          return 1;
        }
        const [beforeRaw, afterRaw] = await Promise.all([
          readFile(beforePath, "utf8"),
          readFile(afterPath, "utf8")
        ]);
        const result = diffSnapshots(JSON.parse(beforeRaw), JSON.parse(afterRaw));
        writeJson(stdout, maybeRedact(result));
        return 0;
      }

      case "report": {
        const client = createGoSeek();
        try {
          const sections = splitCsv(values.sections);
          const snap = await client.getSnapshot({
            sections: sections.length > 0 ? sections : undefined,
            redact: Boolean(values.redact)
          });
          const output = exportReport(snap, {
            format: /** @type {any} */ (values.json ? "json" : values.format),
            redact: Boolean(values.redact)
          });
          stdout.write(`${output}\n`);
          return 0;
        } finally {
          client.dispose();
        }
      }

      case "dns": {
        const host = positionals[1];
        if (!host) {
          stderr.write("Error: `go-seek dns <hostname>` requires a hostname.\n");
          return 1;
        }
        const result = values.records
          ? await getDnsRecords(host)
          : await lookupDns(host, { family: 0, all: true });
        writeJson(stdout, maybeRedact(result));
        return 0;
      }

      case "public-ip": {
        const timeout = Number(values.timeout);
        const result = values.geo
          ? await getPublicNetworkInfo({ includeGeo: true, timeout })
          : await getPublicIp({ timeout });
        writeJson(stdout, maybeRedact(result));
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
