import { EventEmitter } from "node:events";

export interface RedactOptions {
  replacement?: string;
  hash?: boolean;
  fields?: readonly string[];
  redactIps?: boolean;
  redactMacs?: boolean;
  redactSerials?: boolean;
  redactHostnames?: boolean;
  redactUsers?: boolean;
}

export interface GoSeekOptions {
  sections?: string[];
  redact?: boolean | RedactOptions;
}

export interface ElevatedSnapshotOptions {
  sections?: string[];
  confirm?: () => boolean | Promise<boolean>;
  reason?: string;
  timeout?: number;
  cache?: boolean;
  forceRefresh?: boolean;
}

export interface MonitorThresholds {
  cpu?: number;
  memory?: number;
  temperature?: number;
}

export interface MonitoringOptions {
  interval?: number;
  thresholds?: MonitorThresholds;
  alertCooldownMs?: number;
}

export interface MonitorAlert {
  metric: "cpu" | "memory" | "temperature";
  value: number;
  threshold: number;
  timestamp: string;
}

export interface BatteryDevice {
  name: string;
  status: string;
  isCharging: boolean;
  percent: number | null;
  cycleCount: number | null;
  maxCapacity: number | null;
  designCapacity: number | null;
  currentCapacity: number | null;
  healthPercent: number | null;
  voltage: number | null;
  manufacturer: string | null;
  model: string | null;
}

export interface BatteryInfo {
  hasBattery: boolean;
  isCharging: boolean;
  acConnected: boolean | null;
  percent: number | null;
  status: string;
  cycleCount: number | null;
  healthPercent: number | null;
  batteries: BatteryDevice[];
}

export interface EnvironmentInfo {
  isContainer: boolean;
  containerRuntime: "docker" | "kubernetes" | "podman" | "lxc" | "containerd" | null;
  isWsl: boolean;
  wslVersion: 1 | 2 | null;
  isVm: boolean;
  hypervisor: "vmware" | "virtualbox" | "kvm" | "qemu" | "hyper-v" | "xen" | "aws" | "gcp" | "azure" | "parallels" | null;
  isCi: boolean;
  ciProvider: string | null;
  runtime: "node" | "electron";
  nodeVersion: string | null;
  platform: NodeJS.Platform;
  arch: string;
  isElevated: boolean | null;
  shell: string | null;
  timezone: string | null;
  locale: string | null;
  user: string | null;
}

export interface ProcessEntry {
  pid: number;
  ppid: number;
  cpuPercent: number;
  memPercent: number;
  memoryBytes: number;
  state: string;
  user: string;
  name: string;
}

export interface TopProcessesOptions {
  sortBy?: "cpu" | "memory";
  limit?: number;
}

export interface TlsCertificateOptions {
  host: string;
  port?: number;
  servername?: string;
  timeout?: number;
  rejectUnauthorized?: boolean;
}

export interface TlsCertificateResult {
  host: string;
  port: number;
  subject: Record<string, unknown>;
  issuer: Record<string, unknown>;
  subjectAltNames: string[];
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  expired: boolean | null;
  authorized: boolean;
  authorizationError: string | null;
  protocol: string | null;
  cipher: string | null;
  fingerprint256: string | null;
  serialNumber: string | null;
}

export interface TcpLatencyOptions {
  host: string;
  port: number;
  count?: number;
  timeout?: number;
  intervalMs?: number;
}

export interface TcpLatencyResult {
  host: string;
  port: number;
  count: number;
  succeeded: number;
  failed: number;
  lossPercent: number;
  minMs: number | null;
  maxMs: number | null;
  avgMs: number | null;
  jitterMs: number | null;
  samples: TcpConnectivityResult[];
}

export interface ProxyConfig {
  enabled: boolean;
  httpProxy: string | null;
  httpsProxy: string | null;
  socksProxy: string | null;
  noProxy: string | null;
  source: string;
}

export interface VpnInterface {
  name: string;
  addresses: string[];
  type: string;
}

export interface VpnInfo {
  active: boolean;
  interfaces: VpnInterface[];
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
  proxy?: SectionResult<ProxyConfig>;
  vpn?: SectionResult<VpnInfo>;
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
  battery?: SectionResult<BatteryInfo>;
  environment?: SectionResult<EnvironmentInfo>;
  processes?: SectionResult<ProcessEntry[]>;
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
  getBatteryInfo(): Promise<BatteryInfo>;
  getEnvironmentInfo(): Promise<EnvironmentInfo>;
  getProcesses(): Promise<ProcessEntry[]>;
  getTopProcesses(options?: TopProcessesOptions): Promise<ProcessEntry[]>;
  redactSnapshot<T>(value: T, options?: RedactOptions): T;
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
  measureTcpLatency(options: TcpLatencyOptions): Promise<TcpLatencyResult>;
  getTlsCertificate(options: TlsCertificateOptions): Promise<TlsCertificateResult>;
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
  getProxyConfig(): Promise<ProxyConfig>;
  getVpnInterfaces(): Promise<VpnInfo>;
  getAdvancedNetworkInfo(options?: AdvancedNetworkOptions): Promise<AdvancedNetworkInfoResult>;
  getSnapshot(options?: GoSeekOptions): Promise<GoSeekSnapshot>;
  getElevatedSnapshot(options?: ElevatedSnapshotOptions): Promise<GoSeekSnapshot>;
  clearElevatedCache(): void;
  getMetrics(): Promise<Record<string, unknown>>;
  getCapabilities(): Promise<Record<string, unknown>>;
  runHealthCheck(options?: HealthCheckOptions): Promise<HealthCheckReport>;
  doctor(options?: HealthCheckOptions): Promise<HealthCheckReport>;
  getServices(options?: ServiceQueryOptions): Promise<ServiceEntry[]>;
  getRuntimeVersions(options?: RuntimeVersionsOptions): Promise<RuntimeVersionsResult>;
  diffSnapshots(before: Record<string, unknown>, after: Record<string, unknown>, options?: DiffSnapshotsOptions): SnapshotDiffResult;
  getAudioAndDisplays(): Promise<AudioAndDisplaysResult>;
  getMonitors(): Promise<MonitorsResult>;
  exportReport(snapshot: Record<string, unknown>, options?: ExportReportOptions): string;
  getDetailedProcesses(options?: DetailedProcessQueryOptions): Promise<DetailedProcessEntry[]>;
  getRunningApplications(options?: Omit<DetailedProcessQueryOptions, "type">): Promise<DetailedProcessEntry[]>;
  getBackgroundProcesses(options?: Omit<DetailedProcessQueryOptions, "type">): Promise<DetailedProcessEntry[]>;
  detectProcessChanges(before: DetailedProcessEntry[], after: DetailedProcessEntry[]): ProcessChangeReport;
  startProcessMonitoring(options?: ProcessMonitorOptions): ProcessMonitor;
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
export function redactSnapshot<T>(value: T, options?: RedactOptions): T;
export function getBatteryInfo(): Promise<BatteryInfo>;
export function getEnvironmentInfo(): Promise<EnvironmentInfo>;
export function getProcesses(): Promise<ProcessEntry[]>;
export function getTopProcesses(options?: TopProcessesOptions): Promise<ProcessEntry[]>;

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
export function measureTcpLatency(options: TcpLatencyOptions): Promise<TcpLatencyResult>;
export function getTlsCertificate(options: TlsCertificateOptions): Promise<TlsCertificateResult>;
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
export function getProxyConfig(): Promise<ProxyConfig>;
export function getVpnInterfaces(): Promise<VpnInfo>;
export function getAdvancedNetworkInfo(options?: AdvancedNetworkOptions): Promise<AdvancedNetworkInfoResult>;

export interface HealthCheckOptions {
  maxMemoryPercent?: number;
  maxDiskPercent?: number;
  minBatteryPercent?: number;
  minTlsDays?: number;
  dnsHosts?: readonly string[];
  httpUrls?: readonly string[];
  tcpTargets?: ReadonlyArray<{ host: string; port: number }>;
  tlsHosts?: ReadonlyArray<string | { host: string; port?: number }>;
  timeout?: number;
}

export interface HealthCheckEntry {
  name: string;
  status: "pass" | "warn" | "fail";
  detail: string;
  value?: unknown;
}

export interface HealthCheckReport {
  healthy: boolean;
  status: "pass" | "warn" | "fail";
  summary: {
    total: number;
    passed: number;
    warnings: number;
    failed: number;
  };
  checks: HealthCheckEntry[];
  metadata: {
    platform: string;
    runtime: string;
    checkedAt: string;
  };
}

export interface ServiceQueryOptions {
  state?: "all" | "running" | "stopped" | "failed";
  search?: string;
  limit?: number;
}

export interface ServiceEntry {
  name: string;
  displayName: string;
  status: string;
  loadState?: string;
  subState?: string;
  description?: string;
  pid?: number | null;
  lastExitStatus?: number | null;
  startType?: string;
}

export interface RuntimeToolSpec {
  id: string;
  label?: string;
  command: string;
  args?: string[];
}

export interface RuntimeVersionsOptions {
  tools?: readonly RuntimeToolSpec[];
  timeout?: number;
}

export interface RuntimeEntry {
  label: string;
  command: string;
  available: boolean;
  version: string | null;
  raw?: string;
}

export interface RuntimeVersionsResult {
  runtimes: Record<string, RuntimeEntry>;
  installedCount: number;
  totalChecked: number;
  metadata: { collectedAt: string };
}

export interface DiffSnapshotsOptions {
  ignoreKeys?: readonly string[];
}

export interface SnapshotFieldChange {
  path: string;
  type: "added" | "removed" | "changed";
  before?: unknown;
  after?: unknown;
  delta?: number;
}

export interface SnapshotDiffResult {
  changed: boolean;
  totalChanges: number;
  changedSections: string[];
  sections: Record<string, { status: "added" | "removed" | "changed"; changes: SnapshotFieldChange[] }>;
  metadata: { comparedAt: string };
}

export interface AudioAndDisplaysResult {
  displays: Array<Record<string, unknown>>;
  audio: Array<Record<string, unknown>>;
  metadata: {
    platform: string;
    collectedAt: string;
  };
}

export interface MonitorsResult {
  count: number;
  displays: Array<Record<string, unknown>>;
  metadata: {
    platform: string;
    collectedAt: string;
  };
}

export interface ExportReportOptions {
  format?: "markdown" | "md" | "html" | "csv" | "json";
  title?: string;
  redact?: boolean;
}

export const DEFAULT_RUNTIMES: readonly RuntimeToolSpec[];
export function runHealthCheck(options?: HealthCheckOptions): Promise<HealthCheckReport>;
export function doctor(options?: HealthCheckOptions): Promise<HealthCheckReport>;
export function getServices(options?: ServiceQueryOptions): Promise<ServiceEntry[]>;
export function getRuntimeVersions(options?: RuntimeVersionsOptions): Promise<RuntimeVersionsResult>;
export function diffSnapshots(before: Record<string, unknown>, after: Record<string, unknown>, options?: DiffSnapshotsOptions): SnapshotDiffResult;
export function getAudioAndDisplays(): Promise<AudioAndDisplaysResult>;
export function getMonitors(): Promise<MonitorsResult>;
export function exportReport(snapshot: Record<string, unknown>, options?: ExportReportOptions): string;

export interface DetailedProcessEntry {
  pid: number;
  ppid: number | null;
  name: string;
  executablePath: string | null;
  commandLine: string | null;
  args: string[];
  user: string | null;
  cpuPercent: number;
  memPercent: number;
  memoryBytes: number;
  startTime: string | null;
  status: "running" | "sleeping" | "stopped" | "zombie" | "idle" | "unknown";
  state: string;
  cwd: string | null;
  hasWindow: boolean;
  isApplication: boolean;
  accessError: string | null;
}

export interface DetailedProcessQueryOptions {
  type?: "all" | "apps" | "background";
  name?: string;
  search?: string;
  pid?: number;
  pids?: readonly number[];
  sortBy?: "cpu" | "memory" | "pid" | "name";
  limit?: number;
  includeCwd?: boolean;
}

export interface ProcessChangeReport {
  changed: boolean;
  started: DetailedProcessEntry[];
  stopped: DetailedProcessEntry[];
  statusChanged: Array<{
    pid: number;
    name: string;
    beforeStatus: unknown;
    afterStatus: unknown;
    cpuDelta: number;
    memoryDeltaBytes: number;
  }>;
  summary: {
    startedCount: number;
    stoppedCount: number;
    statusChangedCount: number;
  };
  metadata: { comparedAt: string };
}

export interface ProcessMonitorOptions extends DetailedProcessQueryOptions {
  interval?: number;
}

export interface ProcessMonitor extends EventEmitter {
  readonly running: boolean;
  start(): this;
  stop(): this;
  dispose(): void;
}

export function splitCommandLine(commandLine: string): string[];
export function normalizeProcessStatus(rawState: string): DetailedProcessEntry["status"];
export function isApplicationProcess(proc: Record<string, unknown>): boolean;
export function filterProcesses(list: DetailedProcessEntry[], options?: DetailedProcessQueryOptions): DetailedProcessEntry[];
export function getDetailedProcesses(options?: DetailedProcessQueryOptions): Promise<DetailedProcessEntry[]>;
export function getRunningApplications(options?: Omit<DetailedProcessQueryOptions, "type">): Promise<DetailedProcessEntry[]>;
export function getBackgroundProcesses(options?: Omit<DetailedProcessQueryOptions, "type">): Promise<DetailedProcessEntry[]>;
export function detectProcessChanges(before: DetailedProcessEntry[], after: DetailedProcessEntry[]): ProcessChangeReport;
export function createProcessMonitor(options?: ProcessMonitorOptions): ProcessMonitor;
