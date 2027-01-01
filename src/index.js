export { createGoSeek, GoSeek } from "./core/GoSeek.js";
export { createGoSeekError, GoSeekError, isGoSeekError } from "./core/errors.js";
export { ELEVATED_SECTIONS } from "./core/elevated.js";
export { createGoSeekMonitor, GoSeekMonitor } from "./monitoring/monitor.js";
export { redactSnapshot } from "./core/redact.js";
export { getEnvironmentInfo } from "./core/environment.js";
export { getTopProcesses } from "./core/collector.js";
export { runHealthCheck, doctor } from "./core/doctor.js";
export { getServices } from "./core/services.js";
export { getRuntimeVersions, DEFAULT_RUNTIMES } from "./core/runtimes.js";
export { diffSnapshots } from "./core/diff.js";
export { getAudioAndDisplays, getMonitors } from "./core/peripherals.js";
export { exportReport } from "./core/report.js";
export {
  getDetailedProcesses,
  getRunningApplications,
  getBackgroundProcesses,
  filterProcesses,
  detectProcessChanges,
  createProcessMonitor,
  splitCommandLine,
  normalizeProcessStatus,
  isApplicationProcess
} from "./core/processes.js";
import { collectSection } from "./core/collector.js";

/**
 * Collect battery charge, charging state, AC status, and health details (when present).
 */
export function getBatteryInfo() {
  return collectSection("battery");
}

/**
 * List running processes reported by the host operating system.
 */
export function getProcesses() {
  return collectSection("processes");
}

export {
  DNS_RECORD_TYPES,
  BASIC_ADVANCED_NETWORK_SECTIONS,
  ALL_ADVANCED_NETWORK_SECTIONS,
  getBasicNetworkInfo,
  getIpAddresses,
  lookupDns,
  getDnsRecords,
  reverseDnsLookup,
  getDnsServers,
  checkTcpConnectivity,
  checkPortAccessibility,
  checkHttpConnectivity,
  checkHttpsConnectivity,
  measureTcpLatency,
  getTlsCertificate,
  getPublicIp,
  getPublicNetworkInfo,
  getDefaultGateway,
  getRoutingTable,
  getDnsConfig,
  getWifiInfo,
  getLinkSpeeds,
  getNetworkAdapters,
  getActiveConnections,
  getListeningPorts,
  getFirewallRules,
  getProxyConfig,
  getVpnInterfaces,
  getAdvancedNetworkInfo
} from "./core/network/index.js";
