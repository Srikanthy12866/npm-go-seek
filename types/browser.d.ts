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

export interface BrowserSnapshotOptions {
  redact?: boolean | RedactOptions;
}

export interface BrowserGoSeek {
  getCapabilities(): Promise<Record<string, unknown>>;
  getSnapshot(options?: BrowserSnapshotOptions): Promise<Record<string, unknown>>;
  getSystemInfo(): Promise<unknown>;
  getCpuInfo(): Promise<unknown>;
  getMetrics(): Promise<Record<string, unknown>>;
  redactSnapshot<T>(value: T, options?: RedactOptions): T;
  dispose(): void;
}

export interface BrowserGoSeekFactory {
  (): BrowserGoSeek;
  new (): BrowserGoSeek;
}

export declare const BrowserGoSeek: BrowserGoSeekFactory;
export declare function createBrowserGoSeek(): BrowserGoSeek;
export declare function createGoSeek(): BrowserGoSeek;
export declare function redactSnapshot<T>(value: T, options?: RedactOptions): T;
