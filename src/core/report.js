import { redactSnapshot } from "./redact.js";

/**
 * Escape HTML special characters so standalone HTML reports are safe against injection.
 * @param {string} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Escape a single CSV cell value per RFC 4180.
 * @param {unknown} value
 * @returns {string}
 */
function escapeCsv(value) {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

/**
 * Flatten a nested object into `[path, value]` rows suitable for CSV export.
 * @param {unknown} value
 * @param {string} prefix
 * @param {Array<[string, string]>} rows
 */
function flattenToRows(value, prefix, rows) {
  if (value === null || value === undefined || typeof value !== "object") {
    rows.push([prefix || "value", value === undefined ? "" : String(value)]);
    return;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      rows.push([prefix, "[]"]);
      return;
    }
    value.forEach((item, index) => flattenToRows(item, `${prefix}[${index}]`, rows));
    return;
  }
  const entries = Object.entries(value);
  if (entries.length === 0) {
    rows.push([prefix, "{}"]);
    return;
  }
  for (const [key, val] of entries) {
    flattenToRows(val, prefix ? `${prefix}.${key}` : key, rows);
  }
}

/**
 * Export any Go-Seek snapshot or diagnostic object into Markdown, HTML, CSV, or JSON.
 *
 * @param {Record<string, unknown>} snapshot
 * @param {{
 *   format?: "markdown" | "md" | "html" | "csv" | "json",
 *   title?: string,
 *   redact?: boolean
 * }} [options]
 * @returns {string}
 */
export function exportReport(snapshot, { format = "markdown", title = "Go-Seek Diagnostic Report", redact = false } = {}) {
  const data = redact ? redactSnapshot(snapshot) : snapshot;
  const fmt = String(format || "markdown").toLowerCase();
  const generatedAt = new Date().toISOString();

  if (fmt === "json") {
    return JSON.stringify(data, null, 2);
  }

  if (fmt === "csv") {
    /** @type {Array<[string, string]>} */
    const rows = [];
    flattenToRows(data, "", rows);
    const lines = ["field,value", ...rows.map(([k, v]) => `${escapeCsv(k)},${escapeCsv(v)}`)];
    return lines.join("\n");
  }

  if (fmt === "html") {
    const sections = Object.entries(data && typeof data === "object" ? data : {});
    const blocks = sections.map(([key, value]) => {
      const json = JSON.stringify(value, null, 2);
      return `<section style="margin:16px 0;padding:14px 16px;border:1px solid #cbd5e1;border-radius:6px;background:#ffffff;">
  <h2 style="margin:0 0 8px;font-size:16px;color:#0f172a;">${escapeHtml(key)}</h2>
  <pre style="margin:0;padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;overflow-x:auto;font-size:12px;color:#1e293b;">${escapeHtml(json)}</pre>
</section>`;
    });
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;max-width:960px;margin:0 auto;padding:24px;background:#f1f5f9;color:#0f172a;">
  <h1 style="margin:0 0 4px;">${escapeHtml(title)}</h1>
  <p style="margin:0 0 18px;font-size:13px;color:#475569;">Generated at ${escapeHtml(generatedAt)}${redact ? " (redacted)" : ""}</p>
  ${blocks.join("\n  ")}
</body>
</html>`;
  }

  // Default: paste-ready Markdown (great for GitHub issues & bug reports)
  const lines = [
    `# ${title}`,
    "",
    `> Generated at \`${generatedAt}\`${redact ? " · Sensitive fields redacted" : ""}`,
    ""
  ];
  const entries = Object.entries(data && typeof data === "object" ? data : {});
  for (const [key, value] of entries) {
    lines.push(`## ${key}`);
    lines.push("");
    lines.push("```json");
    lines.push(JSON.stringify(value, null, 2));
    lines.push("```");
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}
