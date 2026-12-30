export const SNAPSHOT_FORMAT = "browser-state-diff/snapshot";
export const REPORT_FORMAT = "browser-state-diff/report";
export const FORMAT_VERSION = 1;

/**
 * Why a value is not there.
 * - sensitive: looks like a credential or personal data. Never leaves the page.
 * - uncertain: could not be recognized as harmless. Left out of files unless the user includes it.
 * - too-long, too-deep, too-many: over a limit.
 * - unreadable: the browser did not return it.
 */
export const REASONS = [
  "sensitive", "uncertain", "too-long", "too-deep", "too-many", "unreadable",
] as const;
export type Reason = (typeof REASONS)[number];

export const TYPES = ["object", "array", "encoded", "string", "number", "boolean", "null"] as const;
export type NodeType = (typeof TYPES)[number];

export interface Member {
  name: string;
  value: Node;
}
export interface Omitted {
  type: NodeType;
  omitted: Reason;
}
/** "encoded" is a string that contains a JSON object or array, as most stored values are. */
export type Node =
  | { type: "object"; members: Member[] }
  | { type: "array"; items: Node[] }
  | { type: "encoded"; value: Node }
  | { type: "string"; value: string }
  /** Kept as text, because large numbers would lose digits. */
  | { type: "number"; value: string }
  | { type: "boolean"; value: boolean }
  | { type: "null" }
  | Omitted;

export const isOmitted = (node: Node): node is Omitted => "omitted" in node;

export const AREAS = ["localStorage", "sessionStorage", "indexedDB"] as const;
export type AreaName = (typeof AREAS)[number];

export interface Area {
  /** False when something could not be read, so a missing entry proves nothing. */
  complete: boolean;
  note?: string;
  /** Sorted by name. For indexedDB: one entry per database, with metadata only. */
  entries: Member[];
}

export interface Snapshot extends Record<AreaName, Area> {
  format: typeof SNAPSHOT_FORMAT;
  version: typeof FORMAT_VERSION;
  origin: string;
  label: string;
  /** Whether uncertain values are in this snapshot or were left out when it was saved. */
  values: "included" | "omitted";
}

/** Code unit order: the same on every computer, whatever its language. */
export const byName = (a: { name: string }, b: { name: string }) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
