import { LIMITS } from "./limits.ts";
import { byName, type Node } from "./model.ts";

/** A number as it was written, when a JavaScript number cannot hold it exactly. */
class NumberText {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

const significant = (text: string) =>
  text.replace(/e.*$/i, "").replace(/[-.]/g, "").replace(/^0+/, "").length;

const parseJson = JSON.parse as (
  text: string,
  reviver: (key: string, value: unknown, context?: { source?: string }) => unknown,
) => unknown;

const reviver = (_key: string, value: unknown, context?: { source?: string }) => {
  if (typeof value !== "number") return value;
  const source = context?.source ?? String(value);
  return new NumberText(significant(source) > 15 ? source : String(value));
};

/** What is left of the limits while the values of one snapshot are read. */
export interface Budget {
  nodes: number;
  characters: number;
}
export const newBudget = (): Budget => ({
  nodes: LIMITS.nodes,
  characters: LIMITS.totalLength,
});

function fromJson(value: unknown, depth: number, budget: Budget): Node {
  budget.nodes -= 1;
  if (value === null) return { type: "null" };
  if (typeof value === "boolean") return { type: "boolean", value };
  if (value instanceof NumberText) return { type: "number", value: value.text };
  if (typeof value === "string") return fromText(value, depth, budget);
  const type = Array.isArray(value) ? "array" : "object";
  if (depth >= LIMITS.depth) return { type, omitted: "too-deep" };
  const size = Array.isArray(value) ? value.length : Object.keys(value as object).length;
  if (size > budget.nodes) return { type, omitted: "too-many" };
  if (Array.isArray(value)) {
    return { type: "array", items: value.map((item) => fromJson(item, depth + 1, budget)) };
  }
  return {
    type: "object",
    members: Object.entries(value as object)
      .map(([name, member]) => ({ name, value: fromJson(member, depth + 1, budget) }))
      .sort(byName),
  };
}

/** Reads a stored string. JSON objects and arrays become structure, also when nested as text. */
export function fromText(text: string, depth = 0, budget: Budget = newBudget()): Node {
  if (text.length > LIMITS.valueLength) return { type: "string", omitted: "too-long" };
  if (depth === 0 && (budget.characters -= text.length) < 0) {
    return { type: "string", omitted: "too-many" };
  }
  if (!/^\s*[[{]/.test(text)) return { type: "string", value: text };
  if (depth >= LIMITS.depth) return { type: "encoded", omitted: "too-deep" };
  let parsed: unknown;
  try {
    parsed = parseJson(text, reviver);
  } catch (error) {
    // The engine's own recursion limit. Not a syntax error, so the text may hold anything.
    if (error instanceof RangeError) return { type: "encoded", omitted: "too-deep" };
    return { type: "string", value: text };
  }
  return { type: "encoded", value: fromJson(parsed, depth + 1, budget) };
}
