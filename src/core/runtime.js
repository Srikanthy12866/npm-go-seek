export function detectRuntime() {
  if (typeof process !== "undefined" && process.versions?.electron) return "electron";
  if (typeof process !== "undefined" && process.versions?.node) return "node";
  if (typeof window !== "undefined") return "browser";
  return "unknown";
}