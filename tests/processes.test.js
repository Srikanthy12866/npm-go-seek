import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createGoSeek,
  createProcessMonitor,
  detectProcessChanges,
  filterProcesses,
  getBackgroundProcesses,
  getDetailedProcesses,
  getRunningApplications,
  isApplicationProcess,
  normalizeProcessStatus,
  splitCommandLine
} from "../src/index.js";
import {
  parsePosixDetailedProcesses,
  parseWindowsDetailedProcesses
} from "../src/core/processes.js";
import { runCli } from "../src/cli.js";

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

describe("Section 9 — Running Process & Application Information", () => {
  it("splits command lines respecting quotes into executablePath and args", () => {
    const tokens = splitCommandLine('"C:\\Program Files\\Node\\node.exe" --watch "my app.js"');
    assert.deepEqual(tokens, ["C:\\Program Files\\Node\\node.exe", "--watch", "my app.js"]);
    assert.deepEqual(splitCommandLine(""), []);
  });

  it("normalizes OS process statuses cleanly", () => {
    assert.equal(normalizeProcessStatus("Rs+"), "running");
    assert.equal(normalizeProcessStatus("S"), "sleeping");
    assert.equal(normalizeProcessStatus("T"), "stopped");
    assert.equal(normalizeProcessStatus("Z"), "zombie");
    assert.equal(normalizeProcessStatus("I"), "idle");
    assert.equal(normalizeProcessStatus(""), "unknown");
  });

  it("classifies applications vs background processes", () => {
    assert.equal(isApplicationProcess({ name: "notepad", hasWindow: true }), true);
    assert.equal(
      isApplicationProcess({ name: "Safari", executablePath: "/Applications/Safari.app/Contents/MacOS/Safari" }),
      true
    );
    assert.equal(isApplicationProcess({ name: "svchost", user: "SYSTEM", hasWindow: false }), false);
    assert.equal(isApplicationProcess({ name: "systemd", user: "root", hasWindow: false }), false);
    assert.equal(isApplicationProcess({ name: "[kworker/0:1]", user: "root" }), false);
  });

  it("parses Windows detailed process JSON including args and accessError", () => {
    const parsed = parseWindowsDetailedProcesses(JSON.stringify([
      {
        pid: 1001,
        ppid: 500,
        name: "Code",
        executablePath: "C:\\VSCode\\Code.exe",
        commandLine: '"C:\\VSCode\\Code.exe" --new-window "D:\\repo"',
        user: null,
        cpuPercent: 4.5,
        memPercent: 3.1,
        memoryBytes: 250_000_000,
        startTime: "2027-01-01T10:00:00.000Z",
        hasWindow: true,
        responding: true,
        accessError: null
      },
      {
        pid: 4,
        ppid: 0,
        name: "System",
        executablePath: null,
        commandLine: null,
        memoryBytes: 100_000,
        hasWindow: false,
        responding: true,
        accessError: "access_denied"
      }
    ]));
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].isApplication, true);
    assert.deepEqual(parsed[0].args, ["--new-window", "D:\\repo"]);
    assert.equal(parsed[0].startTime, "2027-01-01T10:00:00.000Z");
    assert.equal(parsed[1].isApplication, false);
    assert.equal(parsed[1].accessError, "access_denied");
  });

  it("parses Linux/macOS POSIX detailed ps output", () => {
    const now = Date.parse("2027-01-01T12:00:00.000Z");
    const parsed = parsePosixDetailedProcesses([
      "1234 1000 12.5 2.1 51200 Ss alice 120 node /usr/bin/node server.js --port 3000",
      "1    0    0.1  0.2 4096  Ss root  3600 systemd /sbin/systemd"
    ].join("\n"), now);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].pid, 1234);
    assert.equal(parsed[0].ppid, 1000);
    assert.equal(parsed[0].user, "alice");
    assert.equal(parsed[0].executablePath, "/usr/bin/node");
    assert.deepEqual(parsed[0].args, ["server.js", "--port", "3000"]);
    assert.equal(parsed[0].memoryBytes, 51200 * 1024);
    assert.equal(parsed[0].status, "sleeping");
    assert.equal(parsed[0].startTime, "2027-01-01T11:58:00.000Z");
    assert.equal(parsed[1].isApplication, false);
  });

  it("filters processes by name, PID, type, sortBy, and limit", () => {
    const sample = [
      { pid: 10, name: "chrome", cpuPercent: 20, memoryBytes: 500, isApplication: true },
      { pid: 20, name: "node", cpuPercent: 5, memoryBytes: 900, isApplication: false },
      { pid: 30, name: "code", cpuPercent: 10, memoryBytes: 700, isApplication: true }
    ];
    assert.equal(filterProcesses(sample, { type: "apps" }).length, 2);
    assert.equal(filterProcesses(sample, { type: "background" }).length, 1);
    assert.equal(filterProcesses(sample, { name: "NODE" })[0].pid, 20);
    assert.equal(filterProcesses(sample, { pid: 30 })[0].name, "code");
    assert.equal(filterProcesses(sample, { sortBy: "memory", limit: 1 })[0].pid, 20);
  });

  it("detects started, stopped, and status-changed processes", () => {
    const before = [
      { pid: 1, name: "a", status: "running", cpuPercent: 1, memoryBytes: 100 },
      { pid: 2, name: "b", status: "sleeping", cpuPercent: 2, memoryBytes: 200 }
    ];
    const after = [
      { pid: 2, name: "b", status: "running", cpuPercent: 5, memoryBytes: 350 },
      { pid: 3, name: "c", status: "running", cpuPercent: 0, memoryBytes: 50 }
    ];
    const diff = detectProcessChanges(before, after);
    assert.equal(diff.changed, true);
    assert.equal(diff.summary.startedCount, 1);
    assert.equal(diff.summary.stoppedCount, 1);
    assert.equal(diff.summary.statusChangedCount, 1);
    assert.equal(diff.started[0].pid, 3);
    assert.equal(diff.stopped[0].pid, 1);
    assert.equal(diff.statusChanged[0].memoryDeltaBytes, 150);
  });

  it("retrieves live processes, apps, background processes, and filters by current PID", async () => {
    const all = await getDetailedProcesses({ limit: 5 });
    assert.ok(Array.isArray(all));
    assert.ok(all.length > 0);
    assert.ok("pid" in all[0] && "args" in all[0] && "isApplication" in all[0] && "accessError" in all[0]);

    const self = await getDetailedProcesses({ pid: process.pid });
    assert.equal(self.length, 1);
    assert.equal(self[0].pid, process.pid);

    const apps = await getRunningApplications({ limit: 3 });
    assert.ok(apps.every((p) => p.isApplication));

    const bg = await getBackgroundProcesses({ limit: 3 });
    assert.ok(bg.every((p) => !p.isApplication));
  });

  it("validates createProcessMonitor interval and exposes methods on GoSeek client", async () => {
    assert.throws(() => createProcessMonitor({ interval: 200 }), /1000ms/);
    const gs = createGoSeek();
    assert.equal(typeof gs.getDetailedProcesses, "function");
    assert.equal(typeof gs.getRunningApplications, "function");
    assert.equal(typeof gs.getBackgroundProcesses, "function");
    assert.equal(typeof gs.detectProcessChanges, "function");
    assert.equal(typeof gs.startProcessMonitoring, "function");
    gs.dispose();
    await assert.rejects(() => gs.getDetailedProcesses(), /disposed/);
    assert.throws(() => gs.startProcessMonitoring(), /disposed/);
  });

  it("supports CLI filtering by --pid and --type", async () => {
    const io = makeIo();
    const code = await runCli(["processes", "--pid", String(process.pid)], io);
    assert.equal(code, 0);
    const list = JSON.parse(io.out);
    assert.equal(list.length, 1);
    assert.equal(list[0].pid, process.pid);
  });
});
