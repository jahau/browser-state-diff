import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { LIMITS } from "../../src/core/limits.ts";
import { fromText } from "../../src/core/values.ts";
import { parseSnapshot, serialize } from "../../src/core/snapshot-file.ts";
import { FAKE, snapshot } from "../helpers.ts";

const valid = () => JSON.parse(serialize(snapshot({ size: "3" }))) as Record<string, unknown>;
const read = (change: (data: Record<string, unknown>) => void) => {
  const data = valid();
  change(data);
  return () => parseSnapshot(JSON.stringify(data));
};
const area = (...entries: unknown[]) => ({ complete: true, entries });
const entry = (value: unknown, name = "x") => ({ name, value });

test("a saved snapshot reads back the same", () => {
  const original = snapshot({ settings: '{"b":[1,{"c":null}],"a":"text"}', plain: "hello" });
  expect(parseSnapshot(serialize(original))).toEqual(original);
});

test("the deepest value that is captured can be opened again", () => {
  const nested = fromText('{"a":'.repeat(LIMITS.depth + 5) + "1" + "}".repeat(LIMITS.depth + 5));
  const original = snapshot({}, { localStorage: { complete: true, entries: [{ name: "x", value: nested }] } });
  expect(serialize(original)).toContain("too-deep");
  expect(parseSnapshot(serialize(original))).toEqual(original);
});

test("the committed example is a current file", () => {
  const text = readFileSync(new URL("../../examples/planner/correct-migration.snapshot.json", import.meta.url), "utf8");
  expect(serialize(parseSnapshot(text))).toBe(text);
});

test.each<[string, () => unknown, RegExp]>([
  ["not JSON", () => parseSnapshot("{"), /not valid JSON/],
  ["another file", () => parseSnapshot('{"name":"package"}'), /not a Browser State Diff snapshot/],
  ["null", () => parseSnapshot("null"), /not a Browser State Diff snapshot/],
  ["a newer version", read((d) => { d.version = 2; }), /newer version/],
  ["no version", read((d) => { delete d.version; }), /unknown version/],
  ["an unknown field", read((d) => { d.cookies = []; }), /unknown field/],
  ["a missing area", read((d) => { delete d.indexedDB; }), /no "indexedDB"/],
  ["a bad origin", read((d) => { d.origin = "javascript:alert(1)"; }), /origin is not valid/],
  ["an origin with a path", read((d) => { d.origin = "https://a.example/x"; }), /origin is not valid/],
  ["a long label", read((d) => { d.label = "x".repeat(81); }), /label is too long/],
  ["a bad value", read((d) => { d.localStorage = area(entry({ type: "string", value: 3 })); }), /not text/],
  ["an unknown type", read((d) => { d.localStorage = area(entry({ type: "script" })); }), /unknown type/],
  ["a null value", read((d) => { d.localStorage = area(entry(null)); }), /unknown type/],
  ["a bad number", read((d) => { d.localStorage = area(entry({ type: "number", value: "my name" })); }), /bad number/],
  ["an unknown reason", read((d) => { d.localStorage = area(entry({ type: "string", omitted: "why" })); }), /unknown reason/],
  ["the same key twice", read((d) => { d.localStorage = area(entry({ type: "null" }), entry({ type: "null" })); }), /same name twice/],
  ["a value in metadata", read((d) => { d.indexedDB = area(entry({ type: "string", value: "Riley" })); }), /stored value/],
  ["too many keys", read((d) => { d.localStorage = area(...Array(LIMITS.entries + 1).fill(entry({ type: "null" }))); }), /too many items/],
])("refuses %s", (_name, run, message) => {
  expect(run).toThrow(message);
});

test("refuses hostile size and nesting before parsing", () => {
  expect(() => parseSnapshot(" ".repeat(LIMITS.fileLength + 1))).toThrow(/too large/);
  expect(() => parseSnapshot("[".repeat(1_000_000))).toThrow(/nested too deeply/);
  // Brackets inside text do not count.
  expect(() => parseSnapshot(JSON.stringify({ text: "[\\\"[".repeat(500) }))).toThrow(/not a Browser/);
});

test("refuses values that are nested deeper than a capture can be", () => {
  let value: unknown = { type: "null" };
  for (let i = 0; i < LIMITS.depth + 5; i++) value = { type: "array", items: [value] };
  expect(read((d) => { d.localStorage = area(entry(value)); })).toThrow(/nested too deeply/);
});

test("redacts sensitive values in a file that somebody edited", () => {
  const result = read((d) => {
    d.localStorage = area(entry({ type: "string", value: "abc" }, "token"), entry({ type: "string", value: FAKE.email }));
  })();
  expect(JSON.stringify(result)).not.toMatch(/abc|riley/);
});
