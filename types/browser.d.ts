export interface BrowserGoSeek {
  getCapabilities(): Promise<Record<string, unknown>>;
  getSnapshot(): Promise<Record<string, unknown>>;
  getSystemInfo(): Promise<unknown>;
  getCpuInfo(): Promise<unknown>;
  getMetrics(): Promise<Record<string, unknown>>;
  dispose(): void;
}

export interface BrowserGoSeekFactory {
  (): BrowserGoSeek;
  new (): BrowserGoSeek;
}

export declare const BrowserGoSeek: BrowserGoSeekFactory;
export declare function createBrowserGoSeek(): BrowserGoSeek;
export declare function createGoSeek(): BrowserGoSeek;
