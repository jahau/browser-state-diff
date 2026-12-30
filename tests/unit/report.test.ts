import { expect, test } from "vitest";
import { code, countUncertainInReport, createReport, toMarkdown } from "../../src/core/report.ts";
import { compareSnapshots } from "../../src/core/compare.ts";
import { serialize } from "../../src/core/snapshot-file.ts";
import { FAKE, snapshot } from "../helpers.ts";

const before = snapshot({ settings: '{"list":"Garden","size":3}', name: "Riley", old: '{"city":"Turku"}', token: FAKE.random });
const after = snapshot({ settings: '{"list":"Balcony","size":4}', name: "Robin", token: FAKE.hex, new: "Private note" });
const VALUES = /Garden|Balcony|Riley|Robin|Turku|Private note/;

test("says what changed without the values, unless they are asked for", () => {
  const safe = createReport(before, after);
  for (const text of [serialize(safe), toMarkdown(safe)]) {
    expect(text).not.toMatch(VALUES);
    expect(text).toContain("size");
  }
  expect(toMarkdown(safe)).toContain("- `list` changed: `text (value left out)` → `text (value left out)`");
  expect(toMarkdown(safe)).toContain("- `size` changed: `3` → `4`");
  expect(countUncertainInReport(compareSnapshots(before, after))).toBe(6);

  const full = createReport(before, after, true);
  expect(full.values).toBe("included");
  expect(toMarkdown(full)).toContain('- `list` changed: `"Garden"` → `"Balcony"`');
  expect(toMarkdown(full)).toContain("**This report contains stored values.**");
  for (const text of [serialize(full), toMarkdown(full)]) {
    expect(text).not.toContain(FAKE.random);
    expect(text).not.toContain(FAKE.hex);
  }
});

test("leaves unchanged entries out and counts them", () => {
  const report = createReport(before, before);
  expect(report.areas.localStorage.counts).toMatchObject({ unchanged: 3, "not-compared": 1 });
  expect(report.areas.localStorage.entries.map(({ name }) => name)).toEqual(["token"]);
  expect(toMarkdown(report)).toContain("**No differences found, but some values could not be compared.**");
});

test("stored text cannot become markup in the report", () => {
  const hostile = "x` **bold** <img src=x>\n# Heading\n| cell |\u202e ``";
  const report = toMarkdown(createReport(snapshot({}), snapshot({ [hostile]: "1" })));
  expect(report).toContain("### Added: ``` x` **bold** <img src=x>\\n# Heading\\n| cell |\\u202e `` ```");
  expect(report).not.toMatch(/^# Heading/m);
  expect(code("")).toBe("`  `");
  expect(code("plain")).toBe("`plain`");
});

test("warns about different origins and incomplete areas", () => {
  const other = snapshot({}, {
    origin: "http://localhost:3000",
    indexedDB: { complete: false, note: "The browser refused access (SecurityError).", entries: [] },
  });
  const text = toMarkdown(createReport(snapshot({}), other));
  expect(text).toContain("- The snapshots are from different origins.");
  expect(text).toContain("Not everything could be read. `The browser refused access (SecurityError).`");
});
