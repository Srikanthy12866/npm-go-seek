import * as linux from "./linux.js";
import * as macos from "./macos.js";
import * as windows from "./windows.js";

export {
  getCpuLoadFromOs,
  getCpuSpeedFromOs,
  resetCpuLoadSample
} from "./helpers.js";
export { parseDpkgStatus } from "./linux.js";

/**
 * Return the native platform collector module for the current OS.
 */
export function getNativeProvider() {
  if (process.platform === "win32") return windows;
  if (process.platform === "darwin") return macos;
  return linux;
}
