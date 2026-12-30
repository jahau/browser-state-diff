import { FORMAT_VERSION, SNAPSHOT_FORMAT, type Member, type Snapshot } from "../src/core/model.ts";
import { redactSnapshot } from "../src/core/privacy.ts";
import { fromText } from "../src/core/values.ts";

export const entries = (stored: Record<string, string>): Member[] =>
  Object.entries(stored).map(([name, text]) => ({ name, value: fromText(text) }));

/** A snapshot as the collector makes it, from plain stored strings. */
export const snapshot = (
  local: Record<string, string>,
  overrides: Partial<Snapshot> = {},
): Snapshot =>
  redactSnapshot({
    format: SNAPSHOT_FORMAT,
    version: FORMAT_VERSION,
    origin: "https://planner.example",
    label: "Test",
    values: "included",
    localStorage: { complete: true, entries: entries(local) },
    sessionStorage: { complete: true, entries: [] },
    indexedDB: { complete: true, entries: [] },
    ...overrides,
  });

/** Joined at run time, so secret scanners do not take the made-up values for real ones. */
export const FAKE = {
  jwt: ["eyJhbGciOiJub25lIn0", "eyJzdWIiOiJkZW1vIn0", "c2lnbmF0dXJl"].join("."),
  github: ["ghp", "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"].join("_"),
  random: ["Zk3v9Qw7Lm2Xc8", "Rt5Yb1Nn4Hj6Pd0"].join(""),
  hex: "0f1e2d3c".repeat(5),
  email: "riley@example.com",
  card: "4111 1111 1111 1111",
};
