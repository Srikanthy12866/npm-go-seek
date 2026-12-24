/**
 * Print structured test result values cleanly during Vitest runs.
 * @param {string} label
 * @param {unknown} value
 */
export function logResult(label, value) {
  console.log(`\n[${label}]`, JSON.stringify(value, null, 2));
}
