export { createGoSeek, GoSeek } from "./core/GoSeek.js";
export { createGoSeekError, GoSeekError, isGoSeekError } from "./core/errors.js";
export { ELEVATED_SECTIONS } from "./core/elevated.js";
export { createGoSeekMonitor, GoSeekMonitor } from "./monitoring/monitor.js";
export { redactSnapshot } from "./core/redact.js";
export { getEnvironmentInfo } from "./core/environment.js";
export { getTopProcesses } from "./core/collector.js";
import { collectSection } from "./core/collector.js";

export function getBatteryInfo() {
  return collectSection("battery");
}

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
