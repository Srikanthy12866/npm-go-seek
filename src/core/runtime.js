/**
 * Detect the current JavaScript runtime (`electron`, `node`, `browser`, or `unknown`).
 */
export function detectRuntime() {
  if (typeof process !== "undefined" && process.versions?.electron) return "electron";
  if (typeof process !== "undefined" && process.versions?.node) return "node";
  if (typeof window !== "undefined") return "browser";
  return "unknown";
}