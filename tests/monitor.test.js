import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const collectorMock = vi.hoisted(() => ({
  collectMetrics: vi.fn()
}));

vi.mock("../src/core/collector.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    collectMetrics: collectorMock.collectMetrics
  };
});

import { createGoSeekMonitor, GoSeekMonitor, createGoSeek } from "../src/index.js";
import { logResult } from "./logHelper.js";

describe("GoSeekMonitor", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    collectorMock.collectMetrics.mockResolvedValue({
      cpu: { available: true, data: { currentLoad: 5 } },
      metadata: { collectedAt: "2026-01-01T00:00:00.000Z" }
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("validates minimum monitoring interval", () => {
    expect(() => createGoSeekMonitor({ interval: 499 })).toThrow(RangeError);
    expect(() => createGoSeekMonitor({ interval: NaN })).toThrow(RangeError);
    expect(() => createGoSeekMonitor({ interval: Infinity })).toThrow(RangeError);
    expect(() => createGoSeekMonitor({ interval: "1000" })).toThrow(RangeError);
    expect(() => createGoSeekMonitor({ interval: 500 })).not.toThrow();
    expect(() => GoSeekMonitor({ interval: 500 })).not.toThrow();
  });

  it("emits started, metrics, and stopped events and is idempotent", async () => {
    const monitor = createGoSeekMonitor({ interval: 1000 });
    const started = vi.fn();
    const metrics = vi.fn();
    const stopped = vi.fn();

    monitor.on("started", started);
    monitor.on("metrics", metrics);
    monitor.on("stopped", stopped);

    expect(monitor.running).toBe(false);
    monitor.start();
    monitor.start();
    expect(monitor.running).toBe(true);
    expect(started).toHaveBeenCalledTimes(1);
    expect(started).toHaveBeenCalledWith({ interval: 1000 });

    await vi.advanceTimersByTimeAsync(0);
    expect(metrics).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(metrics).toHaveBeenCalledTimes(2);
    logResult("monitor.events", {
      started: started.mock.calls.map((c) => c[0]),
      metricsCount: metrics.mock.calls.length,
      lastMetrics: metrics.mock.calls.at(-1)?.[0]
    });

    monitor.stop();
    monitor.stop();
    expect(monitor.running).toBe(false);
    expect(stopped).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(3000);
    expect(metrics).toHaveBeenCalledTimes(2);
  });

  it("skips overlapping ticks while a collection is still in flight", async () => {
    let resolveFirst;
    collectorMock.collectMetrics.mockImplementationOnce(
      () => new Promise((resolve) => { resolveFirst = resolve; })
    );

    const monitor = createGoSeekMonitor({ interval: 500 });
    const metrics = vi.fn();
    monitor.on("metrics", metrics);
    monitor.start();

    await vi.advanceTimersByTimeAsync(1500);
    expect(collectorMock.collectMetrics).toHaveBeenCalledTimes(1);
    expect(metrics).toHaveBeenCalledTimes(0);

    resolveFirst({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(metrics).toHaveBeenCalledTimes(1);

    monitor.dispose();
  });

  it("emits error when collectMetrics rejects", async () => {
    collectorMock.collectMetrics.mockRejectedValueOnce(new Error("boom"));

    const monitor = createGoSeekMonitor({ interval: 500 });
    const onError = vi.fn();
    monitor.on("error", onError);
    monitor.start();

    await vi.advanceTimersByTimeAsync(0);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0].message).toBe("boom");

    monitor.dispose();
  });

  it("dispose stops the monitor and removes listeners", () => {
    const monitor = createGoSeekMonitor({ interval: 500 });
    monitor.on("metrics", () => {});
    monitor.start();
    monitor.dispose();

    expect(monitor.running).toBe(false);
    expect(monitor.listenerCount("metrics")).toBe(0);
  });

  it("GoSeek tracks and stops monitors via stopMonitoring and dispose", () => {
    const client = createGoSeek();
    const m1 = client.startMonitoring({ interval: 500 });
    const m2 = client.startMonitoring({ interval: 1000 });

    expect(m1.running).toBe(true);
    expect(m2.running).toBe(true);

    client.stopMonitoring();
    expect(m1.running).toBe(false);
    expect(m2.running).toBe(false);

    const m3 = client.startMonitoring({ interval: 500 });
    expect(m3.running).toBe(true);
    client.dispose();
    expect(m3.running).toBe(false);
  });

  it("sets running=false before emitting stopped so listeners can safely inspect, stop, or restart", () => {
    const monitor = createGoSeekMonitor({ interval: 500 });
    let runningInsideStopped = null;

    monitor.once("stopped", () => {
      runningInsideStopped = monitor.running;
      monitor.stop(); // Must not recurse
      monitor.start(); // Must be able to restart
    });

    monitor.start();
    monitor.stop();

    expect(runningInsideStopped).toBe(false);
    expect(monitor.running).toBe(true);
    monitor.dispose();
  });

  it("does not emit an error when an in-flight tick rejects after dispose()", async () => {
    let rejectFirst;
    collectorMock.collectMetrics.mockImplementationOnce(
      () => new Promise((_, reject) => { rejectFirst = reject; })
    );

    const monitor = createGoSeekMonitor({ interval: 500 });
    const onError = vi.fn();
    monitor.on("error", onError);
    monitor.start();
    monitor.dispose();

    rejectFirst(new Error("late failure"));
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).not.toHaveBeenCalled();
  });

  it("re-tracks a monitor restarted after stop() so client.stopMonitoring() and dispose() stop it", () => {
    const client = createGoSeek();
    const monitor = client.startMonitoring({ interval: 500 });

    monitor.stop();
    expect(monitor.running).toBe(false);

    monitor.start();
    expect(monitor.running).toBe(true);

    client.stopMonitoring();
    expect(monitor.running).toBe(false);

    monitor.start();
    expect(monitor.running).toBe(true);

    client.dispose();
    expect(monitor.running).toBe(false);
  });
});
