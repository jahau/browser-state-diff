import { expect, test } from "vitest";
import { compareSnapshots, count, verdict } from "../../src/core/compare.ts";
import type { Area } from "../../src/core/model.ts";
import { sanitizeSnapshot } from "../../src/core/privacy.ts";
import { formatPath } from "../../src/core/text.ts";
import { entries, snapshot } from "../helpers.ts";

const compare = (before: Record<string, string>, after: Record<string, string>) =>
  compareSnapshots(snapshot(before), snapshot(after)).localStorage.entries;
const changes = (before: string, after: string) =>
  compare({ x: before }, { x: after })[0]?.changes.map(({ kind, path }) => `${kind} ${formatPath(path)}`);

test("finds added, removed, changed and unchanged keys", () => {
  const result = compare({ a: "1", b: "1", c: "1" }, { b: "2", c: "1", d: "1" });
  expect(result.map(({ name, status }) => `${name} ${status}`)).toEqual([
    "a removed", "b changed", "c unchanged", "d added",
  ]);
  expect(count(result)).toEqual({ added: 1, removed: 1, changed: 1, unchanged: 1, "not-compared": 0 });
});

test("names the path of every difference inside JSON", () => {
  expect(changes('{"a":{"b":[1,2]},"gone":1}', '{"a":{"b":[1,3,4]},"new key":1}')).toEqual([
    "changed a.b[1]", "added a.b[2]", "removed gone", 'added ["new key"]',
  ]);
  expect(changes('{"n":15}', '{"n":"15"}')).toEqual(["changed n"]);
  expect(changes('{"n":null}', "{}")).toEqual(["removed n"]);
  expect(changes('{"user":"{\\"level\\":1}"}', '{"user":"{\\"level\\":2}"}')).toEqual(["changed user.level"]);
});

test("ignores the order of keys and spaces in JSON, but not the order of lists", () => {
  expect(changes('{"a":1,"b":2}', '{ "b": 2, "a": 1 }')).toEqual([]);
  expect(changes("[1,2]", "[2,1]")).toEqual(["changed [0]", "changed [1]"]);
});

test("does not call values equal when it cannot see them", () => {
  const before = snapshot({ authToken: "one", name: "Riley", size: "3" });
  const after = snapshot({ authToken: "two", name: "Riley", size: "3" });
  const statuses = (result: ReturnType<typeof compareSnapshots>) =>
    result.localStorage.entries.map(({ status }) => status);
  expect(statuses(compareSnapshots(before, after))).toEqual(["not-compared", "unchanged", "unchanged"]);
  expect(statuses(compareSnapshots(sanitizeSnapshot(before), after))).toEqual([
    "not-compared", "not-compared", "unchanged",
  ]);
  expect(verdict(compareSnapshots(before, after))).toBe("incomplete");
});

test("does not call an entry removed when the area was not read completely", () => {
  const partly: Area = { complete: false, note: "Refused.", entries: entries({ b: "1" }) };
  const result = compareSnapshots(snapshot({ a: "1", b: "1" }), snapshot({}, { localStorage: partly }));
  expect(result.localStorage.entries.map(({ status }) => status)).toEqual(["not-compared", "unchanged"]);
  expect(verdict(result)).toBe("incomplete");
});

test("says same only for equal, complete snapshots", () => {
  const same = snapshot({ a: "1" });
  expect(verdict(compareSnapshots(same, same))).toBe("same");
  expect(verdict(compareSnapshots(same, snapshot({ a: "2" })))).toBe("differences");
});
