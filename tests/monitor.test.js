import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";

import { createGoSeekMonitor, GoSeekMonitor, createGoSeek } from "../src/index.js";
import { setMonitorDepsForTesting } from "../src/monitoring/monitor.js";
import { logResult } from "./logHelper.js";

/**
 * Flush queued promise microtasks after advancing fake timers.
 * @param {number} [turns]
 */
async function flushMicrotasks(turns = 5) {
  for (let i = 0; i < turns; i++) await Promise.resolve();
}

describe("GoSeekMonitor", () => {
  /** @type {ReturnType<typeof mock.fn>} */
  let collectMetricsMock;

  beforeEach(() => {
    mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
    collectMetricsMock = mock.fn(async () => ({
      cpu: { available: true, data: { currentLoad: 5 } },
      metadata: { collectedAt: "2026-01-01T00:00:00.000Z" }
    }));
    setMonitorDepsForTesting({
      collectMetrics: /** @type {any} */ (collectMetricsMock)
    });
  });

  afterEach(() => {
    setMonitorDepsForTesting();
    mock.timers.reset();
    mock.restoreAll();
  });

  it("validates minimum monitoring interval", () => {
    assert.throws(() => createGoSeekMonitor({ interval: 499 }), RangeError);
    assert.throws(() => createGoSeekMonitor({ interval: NaN }), RangeError);
    assert.throws(() => createGoSeekMonitor({ interval: Infinity }), RangeError);
    assert.throws(() => createGoSeekMonitor({ interval: /** @type {any} */ ("1000") }), RangeError);
    assert.doesNotThrow(() => createGoSeekMonitor({ interval: 500 }));
    assert.doesNotThrow(() => GoSeekMonitor({ interval: 500 }));
  });

  it("emits started, metrics, and stopped events and is idempotent", async () => {
    const monitor = createGoSeekMonitor({ interval: 1000 });
    const started = mock.fn();
    const metrics = mock.fn();
    const stopped = mock.fn();

    monitor.on("started", started);
    monitor.on("metrics", metrics);
    monitor.on("stopped", stopped);

    assert.equal(monitor.running, false);
    monitor.start();
    monitor.start();
    assert.equal(monitor.running, true);
    assert.equal(started.mock.callCount(), 1);
    assert.deepEqual(started.mock.calls[0].arguments, [{ interval: 1000 }]);

    await flushMicrotasks();
    assert.equal(metrics.mock.callCount(), 1);

    mock.timers.tick(1000);
    await flushMicrotasks();
    assert.equal(metrics.mock.callCount(), 2);
    logResult("monitor.events", {
      started: started.mock.calls.map((c) => c.arguments[0]),
      metricsCount: metrics.mock.callCount(),
      lastMetrics: metrics.mock.calls.at(-1)?.arguments[0]
    });

    monitor.stop();
    monitor.stop();
    assert.equal(monitor.running, false);
    assert.equal(stopped.mock.callCount(), 1);

    mock.timers.tick(3000);
    await flushMicrotasks();
    assert.equal(metrics.mock.callCount(), 2);
  });

  it("skips overlapping ticks while a collection is still in flight", async () => {
    /** @type {(value: unknown) => void} */
    let resolveFirst = () => {};
    let first = true;
    collectMetricsMock = mock.fn(() => {
      if (first) {
        first = false;
        return new Promise((resolve) => { resolveFirst = resolve; });
      }
      return Promise.resolve({ ok: true });
    });
    setMonitorDepsForTesting({
      collectMetrics: /** @type {any} */ (collectMetricsMock)
    });

    const monitor = createGoSeekMonitor({ interval: 500 });
    const metrics = mock.fn();
    monitor.on("metrics", metrics);
    monitor.start();

    mock.timers.tick(1500);
    await flushMicrotasks();
    assert.equal(collectMetricsMock.mock.callCount(), 1);
    assert.equal(metrics.mock.callCount(), 0);

    resolveFirst({ ok: true });
    await flushMicrotasks();
    assert.equal(metrics.mock.callCount(), 1);

    monitor.dispose();
  });

  it("emits error when collectMetrics rejects", async () => {
    collectMetricsMock = mock.fn(async () => {
      throw new Error("boom");
    });
    setMonitorDepsForTesting({
      collectMetrics: /** @type {any} */ (collectMetricsMock)
    });

    const monitor = createGoSeekMonitor({ interval: 500 });
    const onError = mock.fn();
    monitor.on("error", onError);
    monitor.start();

    await flushMicrotasks();
    assert.equal(onError.mock.callCount(), 1);
    assert.equal(onError.mock.calls[0].arguments[0].message, "boom");

    monitor.dispose();
  });

  it("dispose stops the monitor and removes listeners", () => {
    const monitor = createGoSeekMonitor({ interval: 500 });
    monitor.on("metrics", () => {});
    monitor.start();
    monitor.dispose();

    assert.equal(monitor.running, false);
    assert.equal(monitor.listenerCount("metrics"), 0);
  });

  it("GoSeek tracks and stops monitors via stopMonitoring and dispose", () => {
    const client = createGoSeek();
    const m1 = client.startMonitoring({ interval: 500 });
    const m2 = client.startMonitoring({ interval: 1000 });

    assert.equal(m1.running, true);
    assert.equal(m2.running, true);

    client.stopMonitoring();
    assert.equal(m1.running, false);
    assert.equal(m2.running, false);

    const m3 = client.startMonitoring({ interval: 500 });
    assert.equal(m3.running, true);
    client.dispose();
    assert.equal(m3.running, false);
  });

  it("sets running=false before emitting stopped so listeners can safely inspect, stop, or restart", () => {
    const monitor = createGoSeekMonitor({ interval: 500 });
    /** @type {boolean | null} */
    let runningInsideStopped = null;

    monitor.once("stopped", () => {
      runningInsideStopped = monitor.running;
      monitor.stop(); // Must not recurse
      monitor.start(); // Must be able to restart
    });

    monitor.start();
    monitor.stop();

    assert.equal(runningInsideStopped, false);
    assert.equal(monitor.running, true);
    monitor.dispose();
  });

  it("does not emit an error when an in-flight tick rejects after dispose()", async () => {
    /** @type {(reason?: unknown) => void} */
    let rejectFirst = () => {};
    collectMetricsMock = mock.fn(
      () => new Promise((_, reject) => { rejectFirst = reject; })
    );
    setMonitorDepsForTesting({
      collectMetrics: /** @type {any} */ (collectMetricsMock)
    });

    const monitor = createGoSeekMonitor({ interval: 500 });
    const onError = mock.fn();
    monitor.on("error", onError);
    monitor.start();
    monitor.dispose();

    rejectFirst(new Error("late failure"));
    await flushMicrotasks();
    assert.equal(onError.mock.callCount(), 0);
  });

  it("re-tracks a monitor restarted after stop() so client.stopMonitoring() and dispose() stop it", () => {
    const client = createGoSeek();
    const monitor = client.startMonitoring({ interval: 500 });

    monitor.stop();
    assert.equal(monitor.running, false);

    monitor.start();
    assert.equal(monitor.running, true);

    client.stopMonitoring();
    assert.equal(monitor.running, false);

    monitor.start();
    assert.equal(monitor.running, true);

    client.dispose();
    assert.equal(monitor.running, false);
  });
});
