import { EventEmitter } from "node:events";

export interface GoSeekOptions {
  sections?: string[];
}

export interface ElevatedSnapshotOptions {
  sections?: string[];
  confirm?: () => boolean | Promise<boolean>;
  reason?: string;
  timeout?: number;
  cache?: boolean;
  forceRefresh?: boolean;
}

export interface MonitoringOptions {
  interval?: number;
}

export interface IpAddressEntry {
  interface: string;
  mac: string;
  address: string;
  family: "IPv4" | "IPv6";
  netmask: string;
  cidr: string | null;
  internal: boolean;
  scopeid: number | null;
}

export interface IpAddressOptions {
  family?: "IPv4" | "IPv6" | "all";
  includeInternal?: boolean;
  interfaceName?: string;
}

export interface IpAddressResult {
  ipv4: IpAddressEntry[];
  ipv6: IpAddressEntry[];
  all: IpAddressEntry[];
}

export interface BasicNetworkInterface {
  name: string;
  mac: string;
  internal: boolean;
  ipv4: IpAddressEntry[];
  ipv6: IpAddressEntry[];
  addresses: IpAddressEntry[];
}

export interface BasicNetworkInfo {
  hostname: string;
  os: {
    platform: string;
    type: string;
    release: string;
    version: string;
  };
  arch: string;
  runtime: "node" | "electron";
  interfaces: BasicNetworkInterface[];
}

export interface DnsLookupOptions {
  family?: 0 | 4 | 6;
  all?: boolean;
}

export interface DnsLookupResult {
  hostname: string;
  addresses: Array<{ address: string; family: "IPv4" | "IPv6" }>;
}

export interface DnsRecordsOptions {
  types?: readonly string[];
}

export interface DnsRecordsResult {
  hostname: string;
  records: Record<string, SectionResult>;
  metadata: { collectedAt: string };
}

export interface ReverseDnsResult {
  ip: string;
  family: "IPv4" | "IPv6";
  hostnames: string[];
}

export interface TcpConnectivityOptions {
  host: string;
  port: number;
  timeout?: number;
}

export interface TcpConnectivityResult {
  host: string;
  port: number;
  protocol: "tcp";
  connected: boolean;
  status: "reachable" | "timeout" | "unreachable";
  latencyMs: number;
  timeoutMs: number;
  error?: string;
}

export interface PortAccessibilityResult {
  host: string;
  port: number;
  accessible: boolean;
  status: "reachable" | "timeout" | "unreachable";
  latencyMs: number;
  timeoutMs: number;
  error?: string;
}

export interface HttpConnectivityOptions {
  url: string;
  method?: string;
  timeout?: number;
  headers?: Record<string, string>;
}

export interface HttpConnectivityResult {
  url: string;
  protocol: "http" | "https";
  connected: boolean;
  ok: boolean;
  status: "reachable" | "timeout" | "unreachable";
  statusCode: number | null;
  statusText: string;
  latencyMs: number;
  timeoutMs: number;
  error?: string;
}

export interface PublicIpOptions {
  family?: "IPv4" | "IPv6" | "both";
  ipv4Url?: string;
  ipv6Url?: string;
  timeout?: number;
}

export interface PublicIpResult {
  ipv4?: SectionResult<string>;
  ipv6?: SectionResult<string>;
}

export interface PublicNetworkInfoOptions {
  ipv4Url?: string;
  ipv6Url?: string;
  geoUrl?: string;
  includeIpv6?: boolean;
  includeGeo?: boolean;
  timeout?: number;
}

export interface PublicNetworkInfoResult {
  ipv4: SectionResult<string>;
  ipv6: SectionResult<string>;
  geolocation: SectionResult<Record<string, unknown>>;
  isp: SectionResult<Record<string, unknown>>;
  asn: SectionResult<Record<string, unknown>>;
  country: SectionResult<Record<string, unknown>>;
  metadata: { collectedAt: string };
}

export interface AdvancedNetworkOptions {
  mode?: "basic" | "advanced";
  sections?: readonly string[];
}

export interface AdvancedNetworkInfoResult {
  gateway?: SectionResult;
  routes?: SectionResult;
  dnsConfig?: SectionResult;
  wifi?: SectionResult;
  linkSpeeds?: SectionResult;
  adapters?: SectionResult;
  stats?: SectionResult;
  connections?: SectionResult;
  listeningPorts?: SectionResult;
  firewall?: SectionResult;
  metadata: {
    mode: "basic" | "advanced";
    runtime: "node" | "electron";
    platform: string;
    architecture: string;
    collectedAt: string;
  };
}

export interface SectionResult<T = unknown> {
  available: boolean;
  data?: T;
  error?: string;
}

export interface GoSeekSnapshot {
  system?: SectionResult;
  cpu?: SectionResult;
  memory?: SectionResult;
  motherboard?: SectionResult;
  bios?: SectionResult;
  gpu?: SectionResult;
  disks?: SectionResult;
  network?: SectionResult;
  usb?: SectionResult;
  pci?: SectionResult;
  software?: SectionResult;
  thermal?: SectionResult;
  metadata?: {
    collectedAt: string;
    runtime: string;
    platform: string;
    architecture: string;
    elevated?: boolean;
  };
}

export interface GoSeekMonitor extends EventEmitter {
  readonly running: boolean;
  start(): this;
  stop(): this;
  dispose(): void;
}

export interface GoSeekMonitorFactory {
  (options?: MonitoringOptions): GoSeekMonitor;
  new (options?: MonitoringOptions): GoSeekMonitor;
}

export declare const GoSeekMonitor: GoSeekMonitorFactory;
export declare function createGoSeekMonitor(options?: MonitoringOptions): GoSeekMonitor;

export interface GoSeek {
  getSystemInfo(): Promise<unknown>;
  getCpuInfo(): Promise<unknown>;
  getMemoryInfo(): Promise<unknown>;
  getMotherboardInfo(): Promise<unknown>;
  getBiosInfo(): Promise<unknown>;
  getGpuInfo(): Promise<unknown>;
  getDiskInfo(): Promise<unknown>;
  getNetworkInfo(): Promise<unknown>;
  getUsbDevices(): Promise<unknown>;
  getPciDevices(): Promise<unknown>;
  getInstalledSoftware(): Promise<unknown>;
  getBasicNetworkInfo(): BasicNetworkInfo;
  getIpAddresses(options?: IpAddressOptions): IpAddressResult;
  lookupDns(hostname: string, options?: DnsLookupOptions): Promise<DnsLookupResult>;
  getDnsRecords(hostname: string, options?: DnsRecordsOptions): Promise<DnsRecordsResult>;
  reverseDnsLookup(ip: string): Promise<ReverseDnsResult>;
  getDnsServers(): string[];
  checkTcpConnectivity(options: TcpConnectivityOptions): Promise<TcpConnectivityResult>;
  checkPortAccessibility(host: string, port: number, options?: { timeout?: number }): Promise<PortAccessibilityResult>;
  checkHttpConnectivity(options: HttpConnectivityOptions): Promise<HttpConnectivityResult>;
  checkHttpsConnectivity(options: HttpConnectivityOptions): Promise<HttpConnectivityResult>;
  getPublicIp(options?: PublicIpOptions): Promise<PublicIpResult>;
  getPublicNetworkInfo(options?: PublicNetworkInfoOptions): Promise<PublicNetworkInfoResult>;
  getDefaultGateway(): Promise<Record<string, unknown>>;
  getRoutingTable(): Promise<Array<Record<string, unknown>>>;
  getDnsConfig(): Promise<{ servers: string[]; searchDomains: string[] }>;
  getWifiInfo(): Promise<Record<string, unknown>>;
  getLinkSpeeds(): Promise<Array<Record<string, unknown>>>;
  getNetworkAdapters(): Promise<Array<Record<string, unknown>>>;
  getActiveConnections(): Promise<Array<Record<string, unknown>>>;
  getListeningPorts(): Promise<Array<Record<string, unknown>>>;
  getFirewallRules(): Promise<Record<string, unknown>>;
  getAdvancedNetworkInfo(options?: AdvancedNetworkOptions): Promise<AdvancedNetworkInfoResult>;
  getSnapshot(options?: GoSeekOptions): Promise<GoSeekSnapshot>;
  getElevatedSnapshot(options?: ElevatedSnapshotOptions): Promise<GoSeekSnapshot>;
  clearElevatedCache(): void;
  getMetrics(): Promise<Record<string, unknown>>;
  getCapabilities(): Promise<Record<string, unknown>>;
  startMonitoring(options?: MonitoringOptions): GoSeekMonitor;
  stopMonitoring(): void;
  dispose(): void;
}

export interface GoSeekFactory {
  (): GoSeek;
  new (): GoSeek;
}

export declare const GoSeek: GoSeekFactory;

export const ELEVATED_SECTIONS: readonly string[];

export interface GoSeekErrorOptions {
  code?: string;
  cause?: unknown;
}

export interface GoSeekError extends Error {
  name: "GoSeekError";
  code: string;
}

export interface GoSeekErrorConstructor {
  (message: string, options?: GoSeekErrorOptions): GoSeekError;
  new (message: string, options?: GoSeekErrorOptions): GoSeekError;
  readonly prototype: GoSeekError;
}

export declare const GoSeekError: GoSeekErrorConstructor;
export declare function createGoSeekError(message: string, options?: GoSeekErrorOptions): GoSeekError;
export declare function isGoSeekError(value: unknown): value is GoSeekError;

export function createGoSeek(): GoSeek;

export const DNS_RECORD_TYPES: readonly string[];
export const BASIC_ADVANCED_NETWORK_SECTIONS: readonly string[];
export const ALL_ADVANCED_NETWORK_SECTIONS: readonly string[];

export function getBasicNetworkInfo(): BasicNetworkInfo;
export function getIpAddresses(options?: IpAddressOptions): IpAddressResult;
export function lookupDns(hostname: string, options?: DnsLookupOptions): Promise<DnsLookupResult>;
export function getDnsRecords(hostname: string, options?: DnsRecordsOptions): Promise<DnsRecordsResult>;
export function reverseDnsLookup(ip: string): Promise<ReverseDnsResult>;
export function getDnsServers(): string[];
export function checkTcpConnectivity(options: TcpConnectivityOptions): Promise<TcpConnectivityResult>;
export function checkPortAccessibility(host: string, port: number, options?: { timeout?: number }): Promise<PortAccessibilityResult>;
export function checkHttpConnectivity(options: HttpConnectivityOptions): Promise<HttpConnectivityResult>;
export function checkHttpsConnectivity(options: HttpConnectivityOptions): Promise<HttpConnectivityResult>;
export function getPublicIp(options?: PublicIpOptions): Promise<PublicIpResult>;
export function getPublicNetworkInfo(options?: PublicNetworkInfoOptions): Promise<PublicNetworkInfoResult>;
export function getDefaultGateway(): Promise<Record<string, unknown>>;
export function getRoutingTable(): Promise<Array<Record<string, unknown>>>;
export function getDnsConfig(): Promise<{ servers: string[]; searchDomains: string[] }>;
export function getWifiInfo(): Promise<Record<string, unknown>>;
export function getLinkSpeeds(): Promise<Array<Record<string, unknown>>>;
export function getNetworkAdapters(): Promise<Array<Record<string, unknown>>>;
export function getActiveConnections(): Promise<Array<Record<string, unknown>>>;
export function getListeningPorts(): Promise<Array<Record<string, unknown>>>;
export function getFirewallRules(): Promise<Record<string, unknown>>;
export function getAdvancedNetworkInfo(options?: AdvancedNetworkOptions): Promise<AdvancedNetworkInfoResult>;
