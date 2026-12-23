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

export class GoSeekMonitor extends EventEmitter {
  readonly running: boolean;
  start(): this;
  stop(): this;
  dispose(): void;
}

export class GoSeek {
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

export const ELEVATED_SECTIONS: readonly string[];

export class GoSeekError extends Error {
  code: string;
}

export function createGoSeek(): GoSeek;
