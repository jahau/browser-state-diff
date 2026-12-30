/**
 * Records docs/media from the real extension in real DevTools. Needs a build, Playwright's
 * Chromium and FFmpeg.
 *
 * A screenshot of DevTools has an empty area where the page is, so the page is put there.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "../tests/e2e/devtools.ts";
import { startDemo } from "./demo-server.ts";

const folder = mkdtempSync(join(tmpdir(), "state-diff-media-"));
const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);
const server = await startDemo(4180);
const session = await launch(9342, "1440,900");
const { page } = session;
try {
  await page.goto("http://127.0.0.1:4180/");
  const panel = await session.openPanel();
  let shots = 0;
  const shoot = async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const number = shots++;
    const [front, back, both] = ["devtools", "page", "both"].map((name) => join(folder, `${name}${number}.png`)) as [string, string, string];
    const { data } = await panel.devtools.send<{ data: string }>("Page.captureScreenshot");
    writeFileSync(front, Buffer.from(data, "base64"));
    await page.screenshot({ path: back });
    ffmpeg("-i", front, "-i", back, "-filter_complex", "overlay=0:0", "-frames:v", "1", both);
    return both;
  };
  const frames: [file: string, seconds: number][] = [];
  const press = async (id: string, release: string) => {
    await page.click(`#${id}`);
    await page.locator("#release", { hasText: release }).waitFor();
  };
  const scroll = (selector: string) =>
    panel.frame.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: "start" })`);

  await press("seed", "release 1");
  await press("migrate", "release 2");
  frames.push([await shoot(), 2]);
  await panel.capture("Before");
  await panel.label("Before", "Correct migration");
  frames.push([await shoot(), 2.5]);
  await press("reset", "none");
  await press("seed", "release 1");
  await press("migrate-broken", "release 2");
  frames.push([await shoot(), 2.5]);
  await panel.capture("After");
  await panel.label("After", "Migration with a bug");
  await panel.waitFor("Differences found");
  const comparison = await shoot();
  frames.push([comparison, 3]);
  await scroll(".area");
  const details = await shoot();
  frames.push([details, 4.5]);
  await panel.click("Export report");
  const report = await shoot();
  frames.push([report, 3.5]);

  const media = (name: string) => new URL(`../docs/media/${name}`, import.meta.url).pathname;
  for (const [file, name] of [[comparison, "comparison.png"], [details, "details.png"], [report, "export.png"]] as const) {
    ffmpeg("-i", file, "-frames:v", "1", media(name));
  }
  const list = join(folder, "frames.txt");
  const last = frames.at(-1) as [string, number];
  writeFileSync(list, [...frames, last].map(([file, seconds]) => `file '${file}'\nduration ${seconds}`).join("\n"));
  ffmpeg("-f", "concat", "-safe", "0", "-i", list, "-vf",
    "fps=2,scale=1080:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=none",
    media("demo.gif"));
} finally {
  await session.close();
  server.close();
  rmSync(folder, { recursive: true, force: true });
}
