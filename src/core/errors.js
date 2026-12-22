export class GoSeekError extends Error {
  constructor(message, { code = "GO_SEEK_ERROR", cause } = {}) {
    super(message, { cause });
    this.name = "GoSeekError";
    this.code = code;
  }
}

export function asErrorInfo(error) {
  return {
    available: false,
    error: error instanceof Error ? error.message : String(error)
  };
}