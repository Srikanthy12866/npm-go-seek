import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  createGoSeek,
  diffSnapshots,
  doctor,
  exportReport,
  getAudioAndDisplays,
  getMonitors,
  getRuntimeVersions,
  getServices,
  runHealthCheck
} from "../src/index.js";
import { runCli } from "../src/cli.js";
import {
  parseLaunchctlServices,
  parseSystemctlServices,
  parseWindowsServices
} from "../src/core/services.js";
import { parseVersionString } from "../src/core/runtimes.js";
import {
  parseMacOsAudioDevices,
  parsePactlDevices,
  parseWindowsAudioDevices
} from "../src/core/peripherals.js";

function makeIo() {
  let stdout = "";
  let stderr = "";
  return {
    stdout: { write: (c) => { stdout += c; } },
    stderr: { write: (c) => { stderr += c; } },
    get out() { return stdout; },
    get err() { return stderr; }
  };
}

describe("v1.3 — Services parsers & query", () => {
  it("parses Linux systemctl output", () => {
    const out = parseSystemctlServices([
      "ssh.service loaded active running OpenBSD Secure Shell server",
      "cron.service loaded inactive dead Regular background program processing daemon",
      "broken.service loaded failed failed Broken Demo Service"
    ].join("\n"));
    assert.equal(out.length, 3);
    assert.equal(out[0].name, "ssh");
    assert.equal(out[0].status, "running");
    assert.equal(out[1].status, "stopped");
    assert.equal(out[2].status, "failed");
  });

  it("parses macOS launchctl output", () => {
    const out = parseLaunchctlServices([
      "PID\tStatus\tLabel",
      "412\t0\tcom.apple.Finder",
      "-\t0\tcom.example.Idle"
    ].join("\n"));
    assert.equal(out.length, 2);
    assert.equal(out[0].status, "running");
    assert.equal(out[0].pid, 412);
    assert.equal(out[1].status, "stopped");
    assert.equal(out[1].pid, null);
  });

  it("parses Windows Get-Service JSON output", () => {
    const out = parseWindowsServices(JSON.stringify([
      { Name: "Dhcp", DisplayName: "DHCP Client", Status: 4, StartType: 2 },
      { Name: "Fax", DisplayName: "Fax", Status: 1, StartType: 3 }
    ]));
    assert.equal(out.length, 2);
    assert.equal(out[0].status, "running");
    assert.equal(out[1].status, "stopped");
  });

  it("queries host services with filter & limit", async () => {
    const list = await getServices({ limit: 5 });
    assert.ok(Array.isArray(list));
    assert.ok(list.length <= 5);
  });
});

describe("v1.3 — Runtime versions", () => {
  it("extracts clean semver from CLI outputs", () => {
    assert.equal(parseVersionString("v24.1.0"), "24.1.0");
    assert.equal(parseVersionString("git version 2.47.1.windows.1"), "2.47.1");
    assert.equal(parseVersionString("Python 3.12.4"), "3.12.4");
    assert.equal(parseVersionString(""), null);
  });

  it("detects node and marks missing binaries unavailable without throwing", async () => {
    const res = await getRuntimeVersions({
      tools: [
        { id: "node", label: "Node.js", command: "node", args: ["--version"] },
        { id: "fake", label: "FakeTool", command: "definitely-not-a-real-binary-xyz", args: ["--version"] }
      ]
    });
    assert.equal(res.runtimes.node.available, true);
    assert.ok(res.runtimes.node.version);
    assert.equal(res.runtimes.fake.available, false);
    assert.equal(res.runtimes.fake.version, null);
    assert.equal(res.installedCount, 1);
    assert.equal(res.totalChecked, 2);
  });
});

describe("v1.3 — diffSnapshots", () => {
  it("detects added, removed, and changed fields with numeric deltas and ignores metadata", () => {
    const before = {
      cpu: { available: true, data: { cores: 8 } },
      memory: { available: true, data: { used: 4000 } },
      oldSection: { available: true },
      metadata: { collectedAt: "2027-01-01T00:00:00.000Z" }
    };
    const after = {
      cpu: { available: true, data: { cores: 8 } },
      memory: { available: true, data: { used: 5500 } },
      newSection: { available: true },
      metadata: { collectedAt: "2027-01-02T00:00:00.000Z" }
    };
    const diff = diffSnapshots(before, after);
    assert.equal(diff.changed, true);
    assert.deepEqual(diff.changedSections.sort(), ["memory", "newSection", "oldSection"]);
    assert.equal(diff.sections.memory.changes[0].delta, 1500);
    assert.equal(diff.sections.newSection.status, "added");
    assert.equal(diff.sections.oldSection.status, "removed");
  });

  it("reports unchanged when snapshots match", () => {
    const snap = { cpu: { available: true, data: { cores: 4 } } };
    const diff = diffSnapshots(snap, snap);
    assert.equal(diff.changed, false);
    assert.equal(diff.totalChanges, 0);
  });
});

describe("v1.3 — Audio & Displays parsers", () => {
  it("parses Linux pactl output", () => {
    const out = parsePactlDevices("0\talsa_output.pci\tPipeWire\ts16le\tRUNNING", "output");
    assert.equal(out.length, 1);
    assert.equal(out[0].direction, "output");
    assert.equal(out[0].name, "alsa_output.pci");
  });

  it("parses Windows audio endpoint JSON", () => {
    const out = parseWindowsAudioDevices(JSON.stringify([
      { FriendlyName: "Speakers (Realtek Audio)", Status: "OK", InstanceId: "SWD\\1" },
      { FriendlyName: "Microphone Array", Status: "OK", InstanceId: "SWD\\2" }
    ]));
    assert.equal(out[0].direction, "output");
    assert.equal(out[1].direction, "input");
  });

  it("parses macOS SPAudioDataType JSON", () => {
    const out = parseMacOsAudioDevices(JSON.stringify({
      SPAudioDataType: [{ _items: [{ _name: "MacBook Pro Speakers", coreaudio_device_output: 2, coreaudio_device_srate: 48000 }] }]
    }));
    assert.equal(out.length, 1);
    assert.equal(out[0].direction, "output");
    assert.equal(out[0].sampleRate, 48000);
  });

  it("returns structured audio/display & monitor reports on current host", async () => {
    const ad = await getAudioAndDisplays();
    assert.ok(Array.isArray(ad.displays));
    assert.ok(Array.isArray(ad.audio));
    const mon = await getMonitors();
    assert.equal(mon.count, mon.displays.length);
  });
});

describe("v1.3 — exportReport", () => {
  const sample = {
    system: { available: true, data: { hostname: "my-secret-box", note: "<script>alert(1)</script>" } }
  };

  it("exports Markdown, HTML (escaped), CSV, and JSON with optional redaction", () => {
    const md = exportReport(sample, { format: "markdown", redact: true });
    assert.ok(md.includes("# Go-Seek Diagnostic Report"));
    assert.ok(md.includes("[REDACTED]"));
    assert.ok(!md.includes("my-secret-box"));

    const html = exportReport(sample, { format: "html" });
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(!html.includes("<script>alert(1)</script>"));

    const csv = exportReport(sample, { format: "csv" });
    assert.ok(csv.startsWith("field,value\n"));
    assert.ok(csv.includes("system.available,true"));

    const json = JSON.parse(exportReport(sample, { format: "json", redact: true }));
    assert.equal(json.system.data.hostname, "[REDACTED]");
  });
});

describe("v1.3 — doctor / runHealthCheck & client exports", () => {
  it("runs local health checks and exposes summary", async () => {
    const report = await runHealthCheck({ maxMemoryPercent: 100, maxDiskPercent: 100 });
    assert.equal(report.healthy, true);
    assert.ok(report.summary.total >= 3);
    assert.ok(report.checks.some((c) => c.name === "memory"));
    assert.ok(report.checks.some((c) => c.name === "disk"));
    assert.ok(report.checks.some((c) => c.name === "battery"));

    const alias = await doctor({ maxMemoryPercent: 100, maxDiskPercent: 100 });
    assert.equal(typeof alias.healthy, "boolean");
  });

  it("exposes all new methods on createGoSeek() and rejects after dispose()", async () => {
    const gs = createGoSeek();
    assert.equal(typeof gs.diffSnapshots, "function");
    assert.equal(typeof gs.exportReport, "function");
    assert.equal(typeof gs.runHealthCheck, "function");
    assert.equal(typeof gs.doctor, "function");
    assert.equal(typeof gs.getServices, "function");
    assert.equal(typeof gs.getRuntimeVersions, "function");
    assert.equal(typeof gs.getAudioAndDisplays, "function");
    assert.equal(typeof gs.getMonitors, "function");
    gs.dispose();
    await assert.rejects(() => gs.doctor(), /disposed/);
    assert.throws(() => gs.diffSnapshots({}, {}), /disposed/);
    assert.throws(() => gs.exportReport({}), /disposed/);
  });
});

describe("v1.3 — CLI commands", () => {
  it("supports diff command on two JSON files", async () => {
    const dir = await mkdtemp(join(tmpdir(), "go-seek-diff-"));
    try {
      const a = join(dir, "a.json");
      const b = join(dir, "b.json");
      await writeFile(a, JSON.stringify({ memory: { used: 100 } }));
      await writeFile(b, JSON.stringify({ memory: { used: 250 } }));
      const io = makeIo();
      const code = await runCli(["diff", a, b], io);
      assert.equal(code, 0);
      const parsed = JSON.parse(io.out);
      assert.equal(parsed.changed, true);
      assert.equal(parsed.sections.memory.changes[0].delta, 150);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("supports doctor, runtimes, report, and displays CLI commands", async () => {
    const ioDoctor = makeIo();
    assert.equal(await runCli(["doctor"], ioDoctor), 0);
    assert.ok(JSON.parse(ioDoctor.out).summary.total >= 3);

    const ioRuntimes = makeIo();
    assert.equal(await runCli(["runtimes"], ioRuntimes), 0);
    assert.equal(JSON.parse(ioRuntimes.out).runtimes.node.available, true);

    const ioReport = makeIo();
    assert.equal(await runCli(["report", "--sections", "system", "--format", "markdown", "--redact"], ioReport), 0);
    assert.ok(ioReport.out.includes("# Go-Seek Diagnostic Report"));

    const ioDisplays = makeIo();
    assert.equal(await runCli(["displays"], ioDisplays), 0);
    assert.ok(Array.isArray(JSON.parse(ioDisplays.out).displays));
  });

  it("errors cleanly on missing dns host or diff args", async () => {
    const io1 = makeIo();
    assert.equal(await runCli(["dns"], io1), 1);
    const io2 = makeIo();
    assert.equal(await runCli(["diff"], io2), 1);
  });
});
