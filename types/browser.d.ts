export class BrowserGoSeek {
  getCapabilities(): Promise<Record<string, unknown>>;
  getSnapshot(): Promise<Record<string, unknown>>;
  getSystemInfo(): Promise<unknown>;
  getCpuInfo(): Promise<unknown>;
  getMetrics(): Promise<Record<string, unknown>>;
  dispose(): void;
}

export function createGoSeek(): BrowserGoSeek;
