import { expect, test, vi } from "vitest";
import { serialize } from "../../src/core/snapshot-file.ts";
import { capture } from "../../src/panel/page.ts";
import { snapshot } from "../helpers.ts";

const ORIGIN = "https://planner.example";
/** Answers as DevTools would: first the origin, then the given results one by one. */
const page = (...answers: unknown[]) => {
  const queue = [ORIGIN, ...answers];
  return vi.fn(async () => queue.shift());
};
const answer = (origin = ORIGIN) =>
  JSON.stringify({ snapshot: serialize(snapshot({ size: "3" }, { origin })) });

test("waits for the result and checks it", async () => {
  const run = page("", "", answer());
  expect((await capture(run, "Before")).localStorage.entries).toHaveLength(1);
  expect(run).toHaveBeenCalledTimes(4);
});

test.each([
  ["a reload", undefined, /reloaded/],
  ["another origin", answer("https://other.example"), /page changed/],
  ["an error", '{"error":"SecurityError"}', /could not be read \(SecurityError\)/],
  ["a forged result", '{"snapshot":"{}"}', /not a Browser State Diff snapshot/],
  ["a result of another type", 42, /reloaded/],
])("explains %s", async (_name, result, message) => {
  await expect(capture(page(result), "Before")).rejects.toThrow(message);
});

test("cannot be broken by the label", async () => {
  const run = page(answer());
  await capture(run, '"); alert(1); ("');
  const [expression] = run.mock.calls[0] as unknown as [string];
  expect(expression).toContain('"\\"); alert(1); (\\""');
});
