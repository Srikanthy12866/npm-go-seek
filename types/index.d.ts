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
