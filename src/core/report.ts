import {
  compareSnapshots, count, verdict, type Change, type ChangeKind, type Comparison, type Counts,
  type EntryResult, type Status, type Verdict,
} from "./compare.ts";
import {
  AREAS, FORMAT_VERSION, isOmitted, REPORT_FORMAT, type AreaName, type Node, type NodeType,
  type Reason, type Snapshot,
} from "./model.ts";
import { countUncertain, sanitizeNode } from "./privacy.ts";
import { formatPath, plural, visible } from "./text.ts";

export const AREA_TITLES: Record<AreaName, string> = {
  localStorage: "localStorage",
  sessionStorage: "sessionStorage",
  indexedDB: "IndexedDB structure",
};
export const VERDICTS: Record<Verdict, string> = {
  differences: "Differences found",
  incomplete: "No differences found, but some values could not be compared",
  same: "No differences found",
};
export const REASON_TEXT: Record<Reason, string> = {
  sensitive: "sensitive, not collected",
  uncertain: "value left out",
  "too-long": "too long",
  "too-deep": "nested too deeply",
  "too-many": "over the size limit",
  unreadable: "could not be read",
};
export const TYPE_TEXT: Record<NodeType, string> = {
  object: "object", array: "list", encoded: "JSON", string: "text", number: "number",
  boolean: "boolean", null: "null",
};

/** One line that describes a value. Long text is cut. */
export function summarize(node: Node, max = 120): string {
  if (isOmitted(node)) return `${TYPE_TEXT[node.type]} (${REASON_TEXT[node.omitted]})`;
  switch (node.type) {
    case "object": return `object with ${plural(node.members.length, "key")}`;
    case "array": return `list with ${plural(node.items.length, "item")}`;
    case "encoded": return `JSON ${summarize(node.value, max)}`;
    case "string": {
      const text = visible(JSON.stringify(node.value));
      return text.length > max ? `${text.slice(0, max - 2)}…"` : text;
    }
    case "number": return node.value;
    case "boolean": return String(node.value);
    case "null": return "null";
  }
}

export interface ReportEntry {
  name: string;
  status: Status;
  before?: Node;
  after?: Node;
  changes: { kind: ChangeKind; path: string; before?: Node; after?: Node }[];
}
export interface Report {
  format: typeof REPORT_FORMAT;
  version: typeof FORMAT_VERSION;
  result: Verdict;
  values: "included" | "omitted";
  before: { label: string; origin: string };
  after: { label: string; origin: string };
  areas: Record<AreaName, { complete: boolean; notes: string[]; counts: Counts; entries: ReportEntry[] }>;
}

const uncertainInEntry = (entry: EntryResult): number =>
  entry.changes.length
    ? entry.changes.reduce((sum, { before, after }) =>
        sum + (before ? countUncertain(before) : 0) + (after ? countUncertain(after) : 0), 0)
    : entry.status === "unchanged" ? 0
      : (entry.before ? countUncertain(entry.before) : 0) + (entry.after ? countUncertain(entry.after) : 0);

/** The number of values that a report leaves out unless the user includes them. */
export const countUncertainInReport = (comparison: Comparison): number =>
  [...comparison.localStorage.entries, ...comparison.sessionStorage.entries]
    .reduce((sum, entry) => sum + uncertainInEntry(entry), 0);

/**
 * The comparison uses everything the panel has. Only the report leaves values out, so it can say
 * that a value changed without telling what it was.
 */
export function createReport(before: Snapshot, after: Snapshot, includeValues = false): Report {
  const comparison = compareSnapshots(before, after);
  const area = (name: AreaName) => {
    const keep = includeValues || name === "indexedDB";
    const nodes = (item: { before?: Node; after?: Node }) => ({
      ...(item.before && { before: keep ? item.before : sanitizeNode(item.before) }),
      ...(item.after && { after: keep ? item.after : sanitizeNode(item.after) }),
    });
    const changed = ({ kind, path, ...rest }: Change) => ({ kind, path: formatPath(path), ...nodes(rest) });
    const { complete, entries } = comparison[name];
    return {
      complete,
      notes: [...new Set([before[name].note, after[name].note].filter((note) => note !== undefined))],
      counts: count(entries),
      entries: entries
        .filter((entry) => entry.status !== "unchanged")
        .map((entry) => ({
          name: entry.name,
          status: entry.status,
          // For a changed entry the list of changes says it all.
          ...(entry.changes.length ? {} : nodes(entry)),
          changes: entry.changes.map(changed),
        })),
    };
  };
  return {
    format: REPORT_FORMAT,
    version: FORMAT_VERSION,
    result: verdict(comparison),
    values: includeValues ? "included" : "omitted",
    before: { label: before.label, origin: before.origin },
    after: { label: after.label, origin: after.origin },
    areas: Object.fromEntries(AREAS.map((name) => [name, area(name)])) as Report["areas"],
  };
}

/** Code that no stored text can break out of: one line, and a fence longer than any inside it. */
export function code(text: string): string {
  const line = visible(text);
  const longest = Math.max(0, ...(line.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const space = /^[` ]|[` ]$/.test(line) || line === "" ? " " : "";
  return `${fence}${space}${line}${space}${fence}`;
}

const MAX_CHANGES = 200;
const STATUS_TEXT: Record<Status, string> = {
  added: "Added", removed: "Removed", changed: "Changed", "not-compared": "Not compared",
  unchanged: "Unchanged",
};

function changeLine({ kind, path, before, after }: ReportEntry["changes"][number]): string {
  const where = path ? code(path) : "value";
  const text = (node?: Node) => (node ? code(summarize(node)) : "");
  switch (kind) {
    case "added": return `${where} added: ${text(after)}`;
    case "removed": return `${where} removed: ${text(before)}`;
    case "changed": return `${where} changed: ${text(before)} → ${text(after)}`;
    case "not-compared": {
      const omitted = [before, after].find((node) => node && isOmitted(node));
      const reason = omitted && isOmitted(omitted) ? REASON_TEXT[omitted.omitted] : "";
      return `${where} not compared: ${reason}`;
    }
  }
}

export function toMarkdown(report: Report): string {
  const lines = [
    "# Browser storage comparison", "",
    `**${VERDICTS[report.result]}.**`, "",
    `- Before: ${code(report.before.label)} from ${code(report.before.origin)}`,
    `- After: ${code(report.after.label)} from ${code(report.after.origin)}`,
    report.values === "included"
      ? "- **This report contains stored values.** Check it before you share it."
      : "- Stored values are left out, except simple settings such as `true`, `42` and `dark`.",
  ];
  if (report.before.origin !== report.after.origin) lines.push("- The snapshots are from different origins.");
  lines.push(
    "", "| Area | Added | Removed | Changed | Not compared | Unchanged |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...AREAS.map((name) => {
      const { counts } = report.areas[name];
      return `| ${AREA_TITLES[name]} | ${counts.added} | ${counts.removed} | ${counts.changed} | ${counts["not-compared"]} | ${counts.unchanged} |`;
    }),
  );
  for (const name of AREAS) {
    const { complete, notes, entries } = report.areas[name];
    if (!entries.length && complete) continue;
    lines.push("", `## ${AREA_TITLES[name]}`);
    if (!complete) {
      lines.push("", `Not everything could be read. ${notes.map(code).join(" ")}`.trim());
    }
    for (const entry of entries) {
      lines.push("", `### ${STATUS_TEXT[entry.status]}: ${code(entry.name)}`, "");
      if (!entry.changes.length) {
        const node = entry.before ?? entry.after;
        if (node) lines.push(`- ${code(summarize(node))}`);
      }
      lines.push(...entry.changes.slice(0, MAX_CHANGES).map((change) => `- ${changeLine(change)}`));
      if (entry.changes.length > MAX_CHANGES) {
        lines.push(`- ${entry.changes.length - MAX_CHANGES} more. The JSON report has all of them.`);
      }
    }
  }
  return `${lines.join("\n")}\n`;
}
