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
 * @typedef {EventEmitter & {
 *   readonly running: boolean,
 *   start: () => GoSeekMonitorInstance,
 *   stop: () => GoSeekMonitorInstance,
 *   dispose: () => void
 * }} GoSeekMonitorInstance
 */

/**
 * Create a function-based periodic metrics monitor backed by EventEmitter.
 * @param {{ interval?: number }} [options]
 * @returns {GoSeekMonitorInstance}
 */
export function createGoSeekMonitor({ interval = 2000 } = {}) {
  if (!Number.isFinite(interval) || interval < 500) {
    throw new RangeError("Monitoring interval must be a number of at least 500ms.");
  }

  const emitter = new EventEmitter();
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let timer;
  let running = false;
  let inFlight = false;

  async function tick() {
    if (!running || inFlight) return;
    inFlight = true;
    try {
      const metrics = await deps.collectMetrics();
      if (running) emitter.emit("metrics", metrics);
    } catch (error) {
      if (running) emitter.emit("error", error);
    } finally {
      inFlight = false;
    }
  }

  function start() {
    if (running) return monitor;
    running = true;
    void tick();
    timer = setInterval(() => void tick(), interval);
    timer.unref?.();
    emitter.emit("started", { interval });
    return monitor;
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = undefined;
    const wasRunning = running;
    running = false;
    if (wasRunning) emitter.emit("stopped");
    return monitor;
  }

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
 * @param {{ interval?: number }} [options]
 * @returns {GoSeekMonitorInstance}
 */
export function GoSeekMonitor(options) {
  return createGoSeekMonitor(options);
}