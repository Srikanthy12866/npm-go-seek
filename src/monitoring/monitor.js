import { EventEmitter } from "node:events";
import { collectMetrics } from "../core/collector.js";

export class GoSeekMonitor extends EventEmitter {
  #interval;
  /** @type {ReturnType<typeof setInterval> | undefined} */
  #timer;
  #running = false;
  #inFlight = false;

  constructor({ interval = 2000 } = {}) {
    super();
    if (!Number.isFinite(interval) || interval < 500) {
      throw new RangeError("Monitoring interval must be a number of at least 500ms.");
    }
    this.#interval = interval;
  }

  get running() {
    return this.#running;
  }

  start() {
    if (this.#running) return this;
    this.#running = true;
    void this.#tick();
    this.#timer = setInterval(() => void this.#tick(), this.#interval);
    this.#timer.unref?.();
    this.emit("started", { interval: this.#interval });
    return this;
  }

  async #tick() {
    if (!this.#running || this.#inFlight) return;
    this.#inFlight = true;
    try {
      const metrics = await collectMetrics();
      if (this.#running) this.emit("metrics", metrics);
    } catch (error) {
      this.emit("error", error);
    } finally {
      this.#inFlight = false;
    }
  }

  stop() {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = undefined;
    if (this.#running) this.emit("stopped");
    this.#running = false;
    return this;
  }

  dispose() {
    this.stop();
    this.removeAllListeners();
  }
}