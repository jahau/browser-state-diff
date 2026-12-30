import { expect, test } from "vitest";
import { LIMITS } from "../../src/core/limits.ts";
import { fromText, newBudget } from "../../src/core/values.ts";

test("reads JSON objects with sorted keys and keeps other text as it is", () => {
  expect(fromText('{"b":1,"a":[true,null,"x"]}')).toEqual({
    type: "encoded",
    value: {
      type: "object",
      members: [
        { name: "a", value: { type: "array", items: [{ type: "boolean", value: true }, { type: "null" }, { type: "string", value: "x" }] } },
        { name: "b", value: { type: "number", value: "1" } },
      ],
    },
  });
  for (const text of ["", "42", "true", '"quoted"', "{broken", "[1,", "hello"]) {
    expect(fromText(text)).toEqual({ type: "string", value: text });
  }
});

test("reads JSON inside JSON strings", () => {
  expect(fromText(JSON.stringify({ user: JSON.stringify({ level: 3 }) }))).toMatchObject({
    value: { members: [{ name: "user", value: { type: "encoded", value: { type: "object" } } }] },
  });
});

test("keeps every digit of large numbers", () => {
  const read = (text: string) => fromText(`[${text}]`);
  expect(read("12345678901234567890")).not.toEqual(read("12345678901234567891"));
  expect(read("12345678901234567890")).toMatchObject({ value: { items: [{ value: "12345678901234567890" }] } });
  expect(read("1.0")).toEqual(read("1"));
  expect(read("0.1")).toMatchObject({ value: { items: [{ value: "0.1" }] } });
});

test("treats __proto__ as an ordinary key", () => {
  expect(fromText('{"__proto__":{"polluted":true}}')).toMatchObject({
    value: { members: [{ name: "__proto__" }] },
  });
  expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
});

test("stops at the limits", () => {
  expect(fromText("x".repeat(LIMITS.valueLength + 1))).toEqual({ type: "string", omitted: "too-long" });
  const deep = (levels: number) => JSON.stringify(fromText("[".repeat(levels) + "]".repeat(levels)));
  expect(deep(LIMITS.depth - 1)).not.toContain("too-deep");
  expect(deep(LIMITS.depth + 1)).toContain("too-deep");
  expect(deep(200_000)).toContain("too-deep");
  expect(fromText(JSON.stringify(Array(LIMITS.nodes + 1).fill(0)))).toEqual({
    type: "encoded", value: { type: "array", omitted: "too-many" },
  });
  const budget = { ...newBudget(), characters: 5 };
  expect(fromText("1234", 0, budget)).toMatchObject({ value: "1234" });
  expect(fromText("1234", 0, budget)).toEqual({ type: "string", omitted: "too-many" });
});
