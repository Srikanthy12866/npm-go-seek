import { EventEmitter } from "node:events";
import { collectMetrics } from "../core/collector.js";

const defaultDeps = { collectMetrics };
let deps = { ...defaultDeps };

/**
 * Override internal monitor dependencies in unit tests.
 * @internal
 * @param {Partial<typeof defaultDeps>} [overrides]
 */
export function setMonitorDepsForTesting(overrides) {
  deps = overrides ? { ...defaultDeps, ...overrides } : { ...defaultDeps };
}

/**
 * @typedef {{
 *   cpu?: number,
 *   memory?: number,
 *   temperature?: number
 * }} MonitorThresholds
 *
 * @typedef {{
 *   interval?: number,
 *   thresholds?: MonitorThresholds,
 *   alertCooldownMs?: number
 * }} MonitorOptions
 *
 * @typedef {EventEmitter & {
 *   readonly running: boolean,
 *   start: () => GoSeekMonitorInstance,
 *   stop: () => GoSeekMonitorInstance,
 *   dispose: () => void
 * }} GoSeekMonitorInstance
 */

/**
 * Create a function-based periodic metrics monitor backed by EventEmitter.
 * Supports optional threshold alerting (`"alert"` event with cooldown).
 * @param {MonitorOptions} [options]
 * @returns {GoSeekMonitorInstance}
 */
  export function createGoSeekMonitor({ interval = 2000, thresholds, alertCooldownMs = 0 } = {}) {
    if (!Number.isFinite(interval) || interval < 500) {
      throw new RangeError("Monitoring interval must be a number of at least 500ms.");
    }
    if (typeof alertCooldownMs !== "number" || !Number.isFinite(alertCooldownMs) || alertCooldownMs < 0) {
      throw new RangeError("alertCooldownMs must be a finite number of at least 0ms.");
    }
    if (thresholds !== undefined) {
      if (!thresholds || typeof thresholds !== "object") {
        throw new RangeError("thresholds must be an object containing cpu, memory, or temperature.");
      }
      for (const key of ["cpu", "memory", "temperature"]) {
        const val = /** @type {Record<string, unknown>} */ (thresholds)[key];
        if (val !== undefined && (typeof val !== "number" || !Number.isFinite(val) || val <= 0)) {
          throw new RangeError(`Threshold "${key}" must be a positive finite number.`);
        }
      }
    }

    const emitter = new EventEmitter();
    /** @type {ReturnType<typeof setInterval> | undefined} */
    let timer;
    let running = false;
    let inFlight = false;
    /** @type {Map<string, number>} */
    const lastAlertAt = new Map();

    /**
     * @param {"cpu" | "memory" | "temperature"} metric
     * @param {number | undefined} value
     * @param {number | undefined} threshold
     */
    function checkThreshold(metric, value, threshold) {
      if (threshold === undefined || typeof value !== "number" || !Number.isFinite(value)) return;
      if (value < threshold) return;
      const now = Date.now();
      const prev = lastAlertAt.get(metric) ?? -Infinity;
      if (alertCooldownMs > 0 && now - prev < alertCooldownMs) return;
      lastAlertAt.set(metric, now);
      emitter.emit("alert", {
        metric,
        value: Number(value.toFixed(2)),
        threshold,
        timestamp: new Date(now).toISOString()
      });
    }

    /** @param {Record<string, any>} metrics */
    function evaluateThresholds(metrics) {
      if (!thresholds || !metrics) return;
      if (metrics.cpu?.available) {
        checkThreshold("cpu", metrics.cpu.data?.currentLoad, thresholds.cpu);
      }
      if (metrics.memory?.available) {
        const total = metrics.memory.data?.total;
        const used = metrics.memory.data?.used;
        const available = metrics.memory.data?.available;
        const effectiveUsed = typeof total === "number" && typeof available === "number"
          ? Math.max(0, total - available)
          : used;
        const memPercent = typeof total === "number" && total > 0 && typeof effectiveUsed === "number"
          ? (effectiveUsed / total) * 100
          : undefined;
        checkThreshold("memory", memPercent, thresholds.memory);
      }
      if (metrics.cpuTemperature?.available) {
        checkThreshold("temperature", metrics.cpuTemperature.data?.main, thresholds.temperature);
      }
    }

    /**
     * Collect one metrics sample, emit `metrics`, and evaluate alert thresholds.
     */
    async function tick() {
      if (!running || inFlight) return;
      inFlight = true;
      try {
        const metrics = await deps.collectMetrics();
        if (running) {
          emitter.emit("metrics", metrics);
          if (running) evaluateThresholds(metrics);
        }
      } catch (error) {
        if (running) emitter.emit("error", error);
      } finally {
        inFlight = false;
      }
    }

    /**
     * Start periodic metrics polling and emit `started`.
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
     * Stop periodic polling, reset alert cooldowns, and emit `stopped` if active.
     */
    function stop() {
      if (timer) clearInterval(timer);
      timer = undefined;
      const wasRunning = running;
      running = false;
      lastAlertAt.clear();
      if (wasRunning) emitter.emit("stopped");
      return monitor;
    }

    /**
     * Stop polling and remove all registered event listeners.
     */
    function dispose() {
      stop();
      emitter.removeAllListeners();
    }

    const monitor = /** @type {GoSeekMonitorInstance} */ (
      Object.defineProperties(emitter, {
        running: { get: () => running, enumerable: true },
        start: { value: start, enumerable: true },
        stop: { value: stop, enumerable: true },
        dispose: { value: dispose, enumerable: true }
      })
    );

    return monitor;
  }

  /**
   * Function-based factory alias for createGoSeekMonitor.
   * Works both with and without `new`.
   * @param {MonitorOptions} [options]
   * @returns {GoSeekMonitorInstance}
   */
  export function GoSeekMonitor(options) {
    return createGoSeekMonitor(options);
  }