import { expect, test } from "vitest";
import type { Node } from "../../src/core/model.ts";
import {
  countUncertain, isHarmless, isSensitiveName, isSensitiveText, redactSnapshot, sanitizeName,
  sanitizeSnapshot,
} from "../../src/core/privacy.ts";
import { entries, FAKE, snapshot } from "../helpers.ts";

test.each([
  "token", "accessToken", "access_token", "X-CSRF-Token", "userPassword", "clientSecret", "apiKey",
  "auth", "app:auth:state", "sessionId", "SESSION", "refreshtoken", "cookie", "pin", "userEmail", "SSOState",
])("%s is a sensitive name", (name) => {
  expect(isSensitiveName(name)).toBe(true);
});

test.each(["author", "theme", "pinned", "shopping", "lastSeen", "tasks", "sidebar", "authenticated"])(
  "%s is not a sensitive name", (name) => {
    expect(isSensitiveName(name)).toBe(false);
  });

test.each([
  FAKE.jwt, FAKE.github, FAKE.random, FAKE.hex, FAKE.email, FAKE.card, `Bearer ${FAKE.random}`,
  `contact ${FAKE.email} today`, "uid=3&token=abcd1234", "https://user:hunter22@example.com/",
  "-----BEGIN PRIVATE KEY-----",
])("%s is sensitive text", (text) => {
  expect(isSensitiveText(text)).toBe(true);
});

test.each([
  "Order seeds", "2026-03-02", "https://example.com/reports/2026/summary-of-the-first-quarter",
  "release-2026-12-25-final-build", "internationalization-settings", "4111 1111 1111 1112",
  "2f1c9b7e-4a52-4b9e-9a51-0c7d2c1f3a10",
])("%s is not sensitive text", (text) => {
  expect(isSensitiveText(text)).toBe(false);
});

test("hides identifying parts of names and keeps names apart", () => {
  expect(sanitizeName("draft:riley@example.com:v2")).toBe("draft:[email]:v2");
  expect(sanitizeName("cache/2f1c9b7e-4a52-4b9e-9a51-0c7d2c1f3a10")).toBe("cache/[uuid]");
  expect(sanitizeName("user.12345678.theme")).toBe("user.[id].theme");
  expect(sanitizeName(`jwt ${FAKE.jwt}`)).toBe("jwt [token]");
  const names = snapshot({ "u.111111": "1", "u.222222": "2" }).localStorage.entries.map(({ name }) => name);
  expect(names).toEqual(["u.[id]", "u.[id] #2"]);
});

test("redacts sensitive values at every level, and repeating it changes nothing", () => {
  const once = snapshot({
    authToken: "plain words",
    state: JSON.stringify({
      user: { password: { deep: "x" }, hasToken: false, note: `mail ${FAKE.email}` },
      persisted: JSON.stringify({ apiKey: "abc", card: 4111111111111111 }),
    }),
  });
  const text = JSON.stringify(once);
  for (const value of ["plain words", "deep", FAKE.email, "abc", "4111111111111111"]) {
    expect(text).not.toContain(value);
  }
  expect(text).toContain('{"name":"hasToken","value":{"type":"boolean","value":false}}');
  expect(redactSnapshot(once)).toEqual(once);
});

test("keeps database metadata, but not names that identify somebody", () => {
  const metadata: Node = {
    type: "object",
    members: [{ name: "sessions", value: { type: "object", members: [{ name: "keyPath", value: { type: "string", value: "token" } }] } }],
  };
  const { indexedDB } = snapshot({}, {
    indexedDB: { complete: true, entries: [{ name: `files-${FAKE.email}`, value: metadata }] },
  });
  expect(indexedDB.entries).toEqual([{ name: "[email]", value: metadata }]);
  expect(sanitizeSnapshot(snapshot({}, { indexedDB })).indexedDB).toEqual(indexedDB);
});

test("leaves out everything that is not certainly harmless", () => {
  const harmless = ["", "0", "-12", "9999", "true", "Dark", "en-GB", "2.10.3"];
  const uncertain = ["12345", "Riley", "monday", "2026-03-02", "1.5", "Garden", "EN"];
  for (const value of harmless) expect(isHarmless({ type: "string", value }), value).toBe(true);
  for (const value of uncertain) expect(isHarmless({ type: "string", value }), value).toBe(false);

  const full = snapshot({ settings: '{"list":"Garden","size":3}', name: "Riley" });
  const safe = sanitizeSnapshot(full);
  expect(safe.values).toBe("omitted");
  expect(JSON.stringify(safe)).not.toMatch(/Garden|Riley/);
  expect(JSON.stringify(safe)).toContain('"value":"3"');
  const count = (all: typeof full) => all.localStorage.entries.reduce((n, { value }) => n + countUncertain(value), 0);
  expect([count(full), count(safe)]).toEqual([2, 0]);
});

test("stays fast on long hostile text", { timeout: 30_000 }, () => {
  const start = performance.now();
  for (const piece of ["a", "eyJ", "-eyJ", "sk-", "a@", "a.", "token ", "1", "-----BEGIN ", "x://", "Basic ", "\t"]) {
    isSensitiveText(piece.repeat(1_000_000 / piece.length));
    sanitizeName(piece.repeat(1_000_000 / piece.length));
  }
  expect(performance.now() - start).toBeLessThan(15_000);
});

test("handles entries in any order", () => {
  const a = entries({ b: "1", a: "2" });
  expect(snapshot({}, { localStorage: { complete: true, entries: a } }))
    .toEqual(snapshot({}, { localStorage: { complete: true, entries: [...a].reverse() } }));
});
