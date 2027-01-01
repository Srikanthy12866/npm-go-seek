/**
 * Recursively compare two JSON-compatible values and collect structured field changes.
 * @param {unknown} before
 * @param {unknown} after
 * @param {string} path
 * @param {Array<{ path: string, type: "added" | "removed" | "changed", before?: unknown, after?: unknown, delta?: number }>} changes
 */
function collectChanges(before, after, path, changes) {
  if (Object.is(before, after)) return;

  if (before === undefined && after !== undefined) {
    changes.push({ path, type: "added", after });
    return;
  }
  if (before !== undefined && after === undefined) {
    changes.push({ path, type: "removed", before });
    return;
  }

  if (typeof before === "number" && typeof after === "number") {
    if (Number.isNaN(before) && Number.isNaN(after)) return;
    changes.push({ path, type: "changed", before, after, delta: Number((after - before).toFixed(4)) });
    return;
  }

  if (
    before === null ||
    after === null ||
    typeof before !== "object" ||
    typeof after !== "object"
  ) {
    changes.push({ path, type: "changed", before, after });
    return;
  }

  if (Array.isArray(before) || Array.isArray(after)) {
    if (!Array.isArray(before) || !Array.isArray(after)) {
      changes.push({ path, type: "changed", before, after });
      return;
    }
    const maxLen = Math.max(before.length, after.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (i >= before.length) {
        changes.push({ path: `${path}[${i}]`, type: "added", after: after[i] });
      } else if (i >= after.length) {
        changes.push({ path: `${path}[${i}]`, type: "removed", before: before[i] });
      } else {
        collectChanges(before[i], after[i], `${path}[${i}]`, changes);
      }
    }
    return;
  }

  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    if (key === "collectedAt" || key === "timestamp") continue;
    const bVal = /** @type {Record<string, unknown>} */ (before)[key];
    const aVal = /** @type {Record<string, unknown>} */ (after)[key];
    const nextPath = path ? `${path}.${key}` : key;
    collectChanges(bVal, aVal, nextPath, changes);
  }
}

/**
 * Compare two Go-Seek snapshots (or any two structured diagnostic objects) and return
 * added, removed, and changed fields with numeric deltas (e.g. RAM/disk changes).
 *
 * @param {Record<string, unknown>} before
 * @param {Record<string, unknown>} after
 * @param {{ ignoreKeys?: readonly string[] }} [options]
 */
export function diffSnapshots(before, after, { ignoreKeys = ["metadata"] } = {}) {
  const b = before && typeof before === "object" ? before : {};
  const a = after && typeof after === "object" ? after : {};
  const ignore = new Set(ignoreKeys);

  const sectionNames = new Set([...Object.keys(b), ...Object.keys(a)]);
  /** @type {Record<string, { status: "added" | "removed" | "changed", changes: Array<{ path: string, type: "added" | "removed" | "changed", before?: unknown, after?: unknown, delta?: number }> }>} */
  const sections = {};
  let totalChanges = 0;

  for (const name of sectionNames) {
    if (ignore.has(name)) continue;
    const bHas = Object.prototype.hasOwnProperty.call(b, name);
    const aHas = Object.prototype.hasOwnProperty.call(a, name);

    if (!bHas && aHas) {
      sections[name] = {
        status: "added",
        changes: [{ path: name, type: "added", after: a[name] }]
      };
      totalChanges += 1;
      continue;
    }
    if (bHas && !aHas) {
      sections[name] = {
        status: "removed",
        changes: [{ path: name, type: "removed", before: b[name] }]
      };
      totalChanges += 1;
      continue;
    }

    /** @type {Array<{ path: string, type: "added" | "removed" | "changed", before?: unknown, after?: unknown, delta?: number }>} */
    const changes = [];
    collectChanges(b[name], a[name], name, changes);
    if (changes.length > 0) {
      sections[name] = { status: "changed", changes };
      totalChanges += changes.length;
    }
  }

  return {
    changed: totalChanges > 0,
    totalChanges,
    changedSections: Object.keys(sections),
    sections,
    metadata: {
      comparedAt: new Date().toISOString()
    }
  };
}
