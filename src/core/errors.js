/**
 * @typedef {Error & { name: "GoSeekError", code: string }} GoSeekErrorInstance
 */

/**
 * Create a GoSeekError instance.
 * @param {string} message
 * @param {{ code?: string, cause?: unknown }} [options]
 * @returns {GoSeekErrorInstance}
 */
export function createGoSeekError(message, { code = "GO_SEEK_ERROR", cause } = {}) {
  const error = /** @type {GoSeekErrorInstance} */ (new Error(message, { cause }));
  error.name = "GoSeekError";
  error.code = code;
  Object.setPrototypeOf(error, GoSeekError.prototype);
  return error;
}

/**
 * Function-based GoSeekError factory/constructor.
 * Supports both `GoSeekError(message, options)` and `new GoSeekError(message, options)`,
 * as well as `error instanceof GoSeekError`.
 * @param {string} message
 * @param {{ code?: string, cause?: unknown }} [options]
 * @returns {GoSeekErrorInstance}
 */
export function GoSeekError(message, options) {
  return createGoSeekError(message, options);
}

GoSeekError.prototype = Object.create(Error.prototype, {
  constructor: {
    value: GoSeekError,
    writable: true,
    configurable: true
  }
});

/**
 * Check whether a value is a GoSeekError.
 * @param {unknown} value
 * @returns {value is GoSeekErrorInstance}
 */
export function isGoSeekError(value) {
  return value instanceof GoSeekError;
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