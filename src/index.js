export { GoSeek } from "./core/GoSeek.js";
export { GoSeekError } from "./core/errors.js";
export { ELEVATED_SECTIONS } from "./core/elevated.js";

import { GoSeek } from "./core/GoSeek.js";

/**
 * Create a Go-Seek host information client.
 * @returns {GoSeek}
 */
export function createGoSeek() {
  return new GoSeek();
}

export { GoSeekMonitor } from "./monitoring/monitor.js";
