import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { Snapshot } from "../../src/core/model.ts";
import { sanitizeSnapshot } from "../../src/core/privacy.ts";
import { serialize } from "../../src/core/snapshot-file.ts";
import { App } from "../../src/panel/App.tsx";
import { saveFile } from "../../src/panel/files.ts";
import type { InspectedPage } from "../../src/panel/page.ts";
import { snapshot } from "../helpers.ts";

vi.mock("../../src/panel/files.ts", async (original) => ({
  ...(await original<object>()),
  saveFile: vi.fn(),
}));
beforeEach(() => vi.mocked(saveFile).mockClear());

const start = (snapshots: (Snapshot | Error)[], origin: string | null = "https://planner.example") => {
  const page: InspectedPage = {
    origin: async () => origin,
    capture: async (label) => {
      const next = snapshots.shift();
      if (!next || next instanceof Error) throw next ?? new Error("No more snapshots");
      return { ...next, label };
    },
    onNavigated: () => () => {},
  };
  render(<App page={page} />);
  return userEvent.setup();
};
const slot = (name: string) => within(screen.getByRole("region", { name }));
const capture = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await screen.findByText("https://planner.example", { selector: ".top code" });
  await user.click(slot(name).getByRole("button", { name: /^Capture/ }));
};

test("captures twice and shows the differences", async () => {
  const user = start([snapshot({ list: "Garden", same: "1" }), snapshot({ list: "Balcony", same: "1" })]);
  await capture(user, "Before");
  expect(screen.getByText("list")).toBeTruthy();
  await capture(user, "After");
  expect(screen.getByRole("heading", { name: "Differences found" })).toBeTruthy();
  expect(screen.getByText('"Garden"')).toBeTruthy();
  expect(screen.queryByText("same")).toBeNull();
  await user.click(screen.getByLabelText("Show unchanged entries"));
  expect(screen.getByText("same")).toBeTruthy();
});

test("the report has values only when they are included, and the choice is not kept", async () => {
  const user = start([snapshot({ list: "Garden" }), snapshot({ list: "Balcony" })]);
  await capture(user, "Before");
  await capture(user, "After");
  const save = async (include: boolean) => {
    await user.click(screen.getByRole("button", { name: "Export report…" }));
    const box = screen.getByRole<HTMLInputElement>("checkbox", { name: "Include stored values" });
    expect(box.checked).toBe(false);
    if (include) await user.click(box);
    await user.click(screen.getByRole("button", { name: /^Save state-diff/ }));
    return vi.mocked(saveFile).mock.lastCall;
  };
  expect(await save(true)).toEqual(["state-diff.with-values.md", expect.stringContaining("Garden"), "text/markdown"]);
  expect(await save(false)).toEqual(["state-diff.md", expect.not.stringContaining("Garden"), "text/markdown"]);
});

test("asks before it compares different origins", async () => {
  const user = start([snapshot({ a: "1" }), snapshot({ a: "2" }, { origin: "http://localhost:3000" })]);
  await capture(user, "Before");
  await capture(user, "After");
  expect(screen.queryByText("Differences found")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Compare anyway" }));
  expect(screen.getByText("Differences found")).toBeTruthy();
});

test("opens a saved snapshot and says that its values are missing", async () => {
  const user = start([]);
  const file = new File([serialize(sanitizeSnapshot(snapshot({ list: "Garden" })))], "a.snapshot.json");
  await user.upload(screen.getByLabelText("Snapshot file for Before"), file);
  expect(await screen.findByText(/Saved without its values/)).toBeTruthy();
  await user.upload(screen.getByLabelText("Snapshot file for After"), new File(["{"], "b.json"));
  expect((await screen.findByRole("alert")).textContent).toBe("The file is not valid JSON.");
});

test("shows errors and pages without storage", async () => {
  const user = start([new Error("The page was reloaded. Capture it again.")]);
  await capture(user, "Before");
  expect(screen.getByRole("alert").textContent).toContain("reloaded");
});

test("cannot capture a page without storage", async () => {
  start([], null);
  await screen.findByText("this page has no readable storage");
  expect(slot("Before").getByRole<HTMLButtonElement>("button", { name: "Capture" }).disabled).toBe(true);
});

test("shows stored markup as text", async () => {
  const user = start([snapshot({ "<img src=x>": '{"html":"<b id=injected>x</b>"}' })]);
  await capture(user, "Before");
  expect(screen.getByText("<img src=x>")).toBeTruthy();
  expect(document.querySelector("#injected, img")).toBeNull();
});
