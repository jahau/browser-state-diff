import {
  AREAS, isOmitted, type AreaName, type Member, type Node, type Snapshot,
} from "./model.ts";
import type { Path } from "./text.ts";

export type ChangeKind = "added" | "removed" | "changed" | "not-compared";
export interface Change {
  kind: ChangeKind;
  path: Path;
  before?: Node;
  after?: Node;
}

/** "not-compared": no difference was seen, but some values were missing on one side. */
export type Status = "added" | "removed" | "changed" | "not-compared" | "unchanged";
export const STATUSES: Status[] = ["added", "removed", "changed", "not-compared", "unchanged"];

export interface EntryResult {
  name: string;
  status: Status;
  before?: Node;
  after?: Node;
  changes: Change[];
}
export interface AreaResult {
  /** False when one of the snapshots could not read the whole area. */
  complete: boolean;
  entries: EntryResult[];
}
export type Comparison = Record<AreaName, AreaResult>;

/** Pairs two lists that are sorted by name. */
function* pairs(before: Member[], after: Member[]): Generator<[string, Node?, Node?]> {
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    const a = before[i];
    const b = after[j];
    if (a && (!b || a.name < b.name)) {
      yield [a.name, a.value, undefined];
      i++;
    } else if (b && (!a || b.name < a.name)) {
      yield [b.name, undefined, b.value];
      j++;
    } else if (a && b) {
      yield [a.name, a.value, b.value];
      i++;
      j++;
    }
  }
}

function compareNodes(before: Node, after: Node, path: Path, changes: Change[]): void {
  if (before.type !== after.type) {
    changes.push({ kind: "changed", path, before, after });
  } else if (isOmitted(before) || isOmitted(after)) {
    changes.push({ kind: "not-compared", path, before, after });
  } else if (before.type === "object" && after.type === "object") {
    for (const [name, a, b] of pairs(before.members, after.members)) {
      compareOptional(a, b, [...path, name], changes);
    }
  } else if (before.type === "array" && after.type === "array") {
    for (let i = 0; i < Math.max(before.items.length, after.items.length); i++) {
      compareOptional(before.items[i], after.items[i], [...path, i], changes);
    }
  } else if (before.type === "encoded" && after.type === "encoded") {
    compareNodes(before.value, after.value, path, changes);
  } else if ("value" in before && "value" in after && before.value !== after.value) {
    changes.push({ kind: "changed", path, before, after });
  }
}

function compareOptional(before: Node | undefined, after: Node | undefined, path: Path, changes: Change[]) {
  if (before && after) compareNodes(before, after, path, changes);
  else if (after) changes.push({ kind: "added", path, after });
  else if (before) changes.push({ kind: "removed", path, before });
}

export function compareSnapshots(before: Snapshot, after: Snapshot): Comparison {
  const compareArea = (name: AreaName): AreaResult => {
    const [a, b] = [before[name], after[name]];
    const entries: EntryResult[] = [];
    for (const [entry, x, y] of pairs(a.entries, b.entries)) {
      const nodes = { ...(x && { before: x }), ...(y && { after: y }) };
      if (x && y) {
        const changes: Change[] = [];
        compareNodes(x, y, [], changes);
        const status = changes.some((change) => change.kind !== "not-compared") ? "changed"
          : changes.length ? "not-compared" : "unchanged";
        entries.push({ name: entry, status, ...nodes, changes });
      } else {
        // An entry that is missing from a partly read area may well exist.
        const status = !(x ? b : a).complete ? "not-compared" : x ? "removed" : "added";
        entries.push({ name: entry, status, ...nodes, changes: [] });
      }
    }
    return { complete: a.complete && b.complete, entries };
  };
  return Object.fromEntries(AREAS.map((name) => [name, compareArea(name)])) as Comparison;
}

export type Counts = Record<Status, number>;
export function count(entries: EntryResult[]): Counts {
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0])) as Counts;
  for (const { status } of entries) counts[status]++;
  return counts;
}

export type Verdict = "differences" | "incomplete" | "same";
export function verdict(comparison: Comparison): Verdict {
  const areas = AREAS.map((name) => comparison[name]);
  const counts = count(areas.flatMap((area) => area.entries));
  if (counts.added + counts.removed + counts.changed) return "differences";
  return counts["not-compared"] || areas.some((area) => !area.complete) ? "incomplete" : "same";
}
