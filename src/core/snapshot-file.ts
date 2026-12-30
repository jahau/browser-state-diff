import { LIMITS } from "./limits.ts";
import {
  AREAS, byName, FORMAT_VERSION, REASONS, SNAPSHOT_FORMAT, TYPES, type Area, type Member,
  type Node, type NodeType, type Reason, type Snapshot,
} from "./model.ts";
import { redactSnapshot } from "./privacy.ts";

export class SnapshotError extends Error {}

const fail = (message: string): never => {
  throw new SnapshotError(message);
};

/** Counts brackets without parsing, so a hostile file cannot exhaust the parser. */
function checkNesting(text: string): void {
  let depth = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{" || char === "[") {
      if (++depth > LIMITS.fileNesting) fail("The file is nested too deeply.");
    } else if (char === "}" || char === "]") depth--;
  }
}

type Fields = Record<string, unknown>;

function fields(value: unknown, where: string, required: string[], optional: string[] = []): Fields {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return fail(`${where} is not an object.`);
  }
  for (const key of Object.keys(value)) {
    if (!required.includes(key) && !optional.includes(key)) fail(`${where} has an unknown field.`);
  }
  for (const key of required) if (!Object.hasOwn(value, key)) fail(`${where} has no "${key}".`);
  return value as Fields;
}

function text(value: unknown, where: string, max: number): string {
  if (typeof value !== "string") return fail(`${where} is not text.`);
  return value.length > max ? fail(`${where} is too long.`) : value;
}

function list(value: unknown, where: string, max: number): unknown[] {
  if (!Array.isArray(value)) return fail(`${where} is not a list.`);
  return value.length > max ? fail(`${where} has too many items.`) : (value as unknown[]);
}

class Reader {
  private nodes = LIMITS.nodes * 3;

  members(value: unknown, where: string, max: number, metadata: boolean, depth: number): Member[] {
    const members = list(value, where, max).map((item) => {
      const member = fields(item, where, ["name", "value"]);
      const name = text(member.name, `A name in ${where}`, LIMITS.nameLength);
      return { name, value: this.node(member.value, where, metadata, depth, name) };
    });
    if (new Set(members.map((member) => member.name)).size !== members.length) {
      fail(`${where} has the same name twice.`);
    }
    return members.sort(byName);
  }

  node(value: unknown, where: string, metadata: boolean, depth: number, name = ""): Node {
    if (--this.nodes < 0) fail("The snapshot has too many values.");
    if (depth > LIMITS.depth + 1) fail(`${where} is nested too deeply.`);
    const type = (value as { type?: unknown } | null)?.type as NodeType;
    if (!TYPES.includes(type)) return fail(`${where} has a value of an unknown type.`);
    if (Object.hasOwn(value as object, "omitted")) {
      const omitted = fields(value, where, ["type", "omitted"]).omitted as Reason;
      return REASONS.includes(omitted) ? { type, omitted } : fail(`${where} has an unknown reason.`);
    }
    if (type === "null") {
      fields(value, where, ["type"]);
      return { type };
    }
    if (type === "object") {
      const { members } = fields(value, where, ["type", "members"]);
      return { type, members: this.members(members, where, LIMITS.nodes, metadata, depth + 1) };
    }
    if (type === "array") {
      const { items } = fields(value, where, ["type", "items"]);
      return {
        type,
        items: list(items, where, LIMITS.nodes).map((item) =>
          this.node(item, where, metadata, depth + 1, name)),
      };
    }
    const inner = fields(value, where, ["type", "value"]).value;
    if (type === "encoded") {
      const node = metadata ? fail(`${where} has a stored value.`) : this.node(inner, where, false, depth);
      return node.type === "object" || node.type === "array"
        ? { type, value: node }
        : fail(`${where} has an encoded value that is not an object or a list.`);
    }
    if (type === "boolean") {
      return typeof inner === "boolean" ? { type, value: inner } : fail(`${where} has a bad boolean.`);
    }
    const content = text(inner, `A value in ${where}`, LIMITS.valueLength);
    if (type === "number" && !/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(content)) {
      fail(`${where} has a bad number.`);
    }
    // Files keep database metadata in full, so stored values must not be able to hide in it.
    if (type === "string" && metadata && name !== "keyPath") fail(`${where} has a stored value.`);
    return { type, value: content };
  }

  area(value: unknown, where: string): Area {
    const area = fields(value, where, ["complete", "entries"], ["note"]);
    if (typeof area.complete !== "boolean") fail(`${where} has a bad "complete".`);
    const entries = this.members(area.entries, where, LIMITS.entries, where === "indexedDB", 0);
    return {
      complete: area.complete as boolean,
      ...(area.note === undefined ? {} : { note: text(area.note, `The note in ${where}`, 200) }),
      entries,
    };
  }
}

export function isWebOrigin(origin: string): boolean {
  try {
    return new URL(origin).origin === origin;
  } catch {
    return false;
  }
}

/** Reads a snapshot from a file or from the page. Neither is trusted. */
export function parseSnapshot(source: string): Snapshot {
  if (source.length > LIMITS.fileLength) fail("The snapshot is too large.");
  checkNesting(source);
  let data: unknown;
  try {
    data = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch {
    fail("The file is not valid JSON.");
  }
  const head = data as { format?: unknown; version?: unknown } | null;
  if (typeof head !== "object" || head?.format !== SNAPSHOT_FORMAT) {
    fail("The file is not a Browser State Diff snapshot.");
  }
  if (typeof head?.version === "number" && head.version > FORMAT_VERSION) {
    fail("The snapshot was made by a newer version of Browser State Diff.");
  }
  if (head?.version !== FORMAT_VERSION) fail("The snapshot has an unknown version.");
  const root = fields(data, "The snapshot", [
    "format", "version", "origin", "label", "values", ...AREAS,
  ]);
  const origin = text(root.origin, "The origin", 300);
  if (!isWebOrigin(origin)) fail("The origin is not valid.");
  if (root.values !== "included" && root.values !== "omitted") fail('The snapshot has a bad "values".');
  const reader = new Reader();
  return redactSnapshot({
    format: SNAPSHOT_FORMAT,
    version: FORMAT_VERSION,
    origin,
    label: text(root.label, "The label", LIMITS.labelLength),
    values: root.values as Snapshot["values"],
    localStorage: reader.area(root.localStorage, "localStorage"),
    sessionStorage: reader.area(root.sessionStorage, "sessionStorage"),
    indexedDB: reader.area(root.indexedDB, "indexedDB"),
  });
}

/** The same state gives the same bytes: fixed order, no time, no browser version. */
export const serialize = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
