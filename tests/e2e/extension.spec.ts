import { readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { startDemo } from "../../scripts/demo-server.ts";
import type { Report } from "../../src/core/report.ts";
import { parseSnapshot } from "../../src/core/snapshot-file.ts";
import { launch, type Panel, type Session } from "./devtools.ts";

// The port is part of the origin, and so of the committed example files.
const DEMO = "http://127.0.0.1:4180/";
const SECRETS = ["must-stay-in-the-page", "riley@example.com"];
const VALUES = ["Garden", "monday", "greenhouse", "2026-03-14"];

let server: Server;
let session: Session;
let panel: Panel;

test.beforeAll(async () => {
  server = await startDemo(4180);
});
test.afterAll(() => {
  server.close();
});
test.beforeEach(async () => {
  session = await launch(9341);
  await session.page.goto(DEMO);
});
test.afterEach(async () => {
  await session.close();
});

const press = async (id: string, release: string) => {
  await session.page.click(`#${id}`);
  await expect(session.page.locator("#release")).toHaveText(release);
};

/** Compares with a file in examples/. UPDATE_EXAMPLES=1 writes the file instead. */
const expectExample = (name: string, content: string) => {
  const url = new URL(`../../examples/planner/${name}`, import.meta.url);
  if (process.env.UPDATE_EXAMPLES) writeFileSync(url, content);
  expect(content).toBe(readFileSync(url, "utf8"));
};

/** Everything the page stores, read by the page itself. */
const pageState = () =>
  session.page.evaluate(async () => ({
    local: { ...localStorage },
    session: { ...sessionStorage },
    cookie: document.cookie,
    databases: await indexedDB.databases(),
    symbols: Object.getOwnPropertySymbols(window).map(String).filter((name) => name.includes("state-diff")),
  }));

test("finds a regression in the demo migration and leaves values out of files", async () => {
  await press("seed", "release 1");
  panel = await session.openPanel();
  await press("migrate", "release 2");
  await panel.capture("Before");
  await panel.label("Before", "Correct migration");
  await panel.click("Save…", "Before");
  const snapshot = await panel.save();
  expect(snapshot.name).toBe("correct-migration.snapshot.json");
  expectExample("correct-migration.snapshot.json", snapshot.content);

  await press("reset", "none");
  await press("seed", "release 1");
  await press("migrate-broken", "release 2");
  await panel.capture("After");
  await panel.label("After", "Migration with a bug");
  await panel.waitFor("Differences found");
  const text = await panel.text();
  for (const part of ["reminders.minutesBefore", '"15"', "weekStart", '"monday"', "byDue", "records"]) {
    expect(text).toContain(part);
  }

  await panel.click("Export report");
  const markdown = await panel.save();
  expect(markdown.name).toBe("state-diff.md");
  expectExample("regression.md", markdown.content);
  await panel.click("Export report");
  await panel.click("JSON");
  const json = await panel.save();
  expectExample("regression.json", json.content);
  expect((JSON.parse(json.content) as Report).result).toBe("differences");

  for (const { content } of [snapshot, markdown, json]) {
    for (const value of [...SECRETS, ...VALUES]) expect(content).not.toContain(value);
  }
});

test("includes values only after the user asks, and never the sensitive ones", async () => {
  await press("seed", "release 1");
  panel = await session.openPanel();
  await panel.capture("Before");
  const shown = await panel.frame.evaluate<string>("document.body.textContent");
  for (const secret of SECRETS) expect(shown).not.toContain(secret);

  await panel.click("Save…", "Before");
  await panel.click("Include stored values");
  await panel.waitFor("Look through the file before you share it");
  const file = await panel.save();
  expect(file.name).toBe("before.with-values.snapshot.json");
  for (const value of VALUES) expect(file.content).toContain(value);
  for (const secret of SECRETS) expect(file.content).not.toContain(secret);

  // The next file starts without values again.
  await panel.click("Save…", "Before");
  const next = await panel.save();
  expect(next.name).toBe("before.snapshot.json");
  for (const value of VALUES) expect(next.content).not.toContain(value);

  // The file with values works as the other side of a comparison.
  await panel.open("After", file.name, file.content);
  await panel.waitFor("No differences found, but some values could not be compared");
});

test("gives the same bytes for the same state", async () => {
  panel = await session.openPanel();
  const files: string[] = [];
  for (let i = 0; i < 2; i++) {
    await press("reset", "none");
    await press("seed", "release 1");
    await panel.capture("Before");
    await panel.click("Save…", "Before");
    files.push((await panel.save()).content);
  }
  expect(files[0]).toBe(files[1]);
});

test("changes nothing in the page and creates no database", async () => {
  await press("seed", "release 1");
  // The page lists a database that does not exist, as if it was deleted a moment ago.
  await session.page.evaluate(() => {
    const list = indexedDB.databases.bind(indexedDB);
    indexedDB.databases = async () => [...(await list()), { name: "ghost", version: 1 }];
    Object.assign(window, { realDatabases: list });
  });
  const before = await pageState();
  panel = await session.openPanel();
  await panel.capture("Before");
  expect(await pageState()).toEqual(before);
  const real = await session.page.evaluate(() =>
    (window as unknown as { realDatabases: typeof indexedDB.databases }).realDatabases());
  expect(real).toEqual([{ name: "planner", version: 1 }]);
  await panel.click("Save…", "Before");
  const { content } = await panel.save();
  expect(parseSnapshot(content).indexedDB.entries.map(({ name }) => name)).toEqual(["planner"]);
  // The page can still upgrade the database, so the extension did not keep it open.
  await press("migrate", "release 2");
});

test("reads only the inspected origin, and has no other access", async () => {
  const CSP = "default-src 'none'; frame-src http://127.0.0.1:4180";
  const other = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html", "content-security-policy": CSP })
      .end(`<title>Other</title><iframe src="${DEMO}"></iframe>`);
  }).listen(4182, "127.0.0.1");
  try {
    await press("seed", "release 1");
    panel = await session.openPanel();
    await panel.capture("Before");

    // Another port is another origin. It embeds the demo, whose storage must not show up.
    await session.page.goto("http://127.0.0.1:4182/");
    await session.page.evaluate(() => localStorage.setItem("other.theme", "light"));
    await panel.waitFor("Inspected origin: http://127.0.0.1:4182");
    await panel.capture("After");
    await panel.waitFor("The snapshots are from different origins");
    expect(await panel.text()).not.toContain("Differences found");
    await panel.click("Save…", "After");
    const { localStorage: local, indexedDB: databases, origin } = parseSnapshot((await panel.save()).content);
    expect(origin).toBe("http://127.0.0.1:4182");
    expect(local.entries.map(({ name }) => name)).toEqual(["other.theme"]);
    expect(databases.entries).toEqual([]);
    await panel.click("Compare anyway");
    await panel.waitFor("Differences found");

    const access = await panel.frame.evaluate(`(async () => ({
      apis: ["cookies", "storage", "scripting", "history", "webRequest", "debugger", "downloads"]
        .filter((api) => chrome[api]),
      addresses: (await chrome.tabs.query({})).filter((tab) => tab.url || tab.title).length,
      request: await fetch("${DEMO}").then(() => "sent", () => "blocked"),
      permissions: await chrome.permissions.getAll(),
    }))()`);
    // Chrome adds "devtools" by itself for devtools_page.
    expect(access).toEqual({
      apis: [], addresses: 0, request: "blocked", permissions: { permissions: ["devtools"], origins: [] },
    });
  } finally {
    other.close();
  }
});

test("explains pages without storage and files it cannot read", async () => {
  panel = await session.openPanel();
  await panel.open("Before", "bad.json", '{"format":"something else"}');
  await panel.waitFor("The file is not a Browser State Diff snapshot.");
  await session.page.goto("data:text/html,<title>No origin</title>");
  await panel.waitFor("this page has no readable storage");
});
