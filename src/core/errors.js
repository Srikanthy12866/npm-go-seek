export class GoSeekError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string, cause?: unknown }} [options]
   */
  constructor(message, { code = "GO_SEEK_ERROR", cause } = {}) {
    super(message, { cause });
    this.name = "GoSeekError";
    this.code = code;
  }
}

/**
 * @param {unknown} error
 * @returns {{ available: false, error: string }}
 */
export function asErrorInfo(error) {
  return {
    available: false,
    error: error instanceof Error ? error.message : String(error)
  };
}