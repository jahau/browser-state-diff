import collector from "virtual:collector";
import { LIMITS } from "../core/limits.ts";
import type { Snapshot } from "../core/model.ts";
import { isWebOrigin, parseSnapshot } from "../core/snapshot-file.ts";

/** The inspected page, as far as the panel may use it. */
export interface InspectedPage {
  /** The origin of the top frame, or null for a page without storage, such as chrome://settings. */
  origin(): Promise<string | null>;
  capture(label: string): Promise<Snapshot>;
  onNavigated(listener: () => void): () => void;
}

type Evaluate = (expression: string) => Promise<unknown>;

/** Runs in the top frame of the inspected tab. Chrome allows this to DevTools panels only. */
const evaluate: Evaluate = (expression) =>
  new Promise((resolve, reject) => {
    chrome.devtools.inspectedWindow.eval(expression, (result: unknown, problem) => {
      if (problem?.isError || problem?.isException) reject(new Error("The page cannot be read."));
      else resolve(result);
    });
  });

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function capture(run: Evaluate, label: string): Promise<Snapshot> {
  const id = `browser-state-diff:${crypto.randomUUID()}`;
  const key = `Symbol.for(${JSON.stringify(id)})`;
  const origin = await run(
    `(() => { ${collector}\n; return collector.start(${JSON.stringify(id)}, ${JSON.stringify(label)}); })()`,
  );
  const deadline = Date.now() + LIMITS.captureMs;
  while (Date.now() < deadline) {
    await wait(50);
    // Takes the result out of the page as soon as it is there.
    const answer = await run(
      `(() => { const key = ${key}; const value = window[key]; if (value) delete window[key]; return value; })()`,
    );
    if (answer === "") continue;
    if (typeof answer !== "string") throw new Error("The page was reloaded. Capture it again.");
    if (answer.length > LIMITS.fileLength * 2) throw new Error("The page has too much stored data.");
    const { snapshot, error } = JSON.parse(answer) as { snapshot?: unknown; error?: unknown };
    if (typeof snapshot !== "string") throw new Error(`The page could not be read (${String(error)}).`);
    const result = parseSnapshot(snapshot);
    if (result.origin !== origin) throw new Error("The page changed. Capture it again.");
    return result;
  }
  await run(`delete window[${key}]`);
  throw new Error("Reading the page took too long.");
}

export const inspectedPage: InspectedPage = {
  async origin() {
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        const origin = await evaluate("location.origin");
        return typeof origin === "string" && isWebOrigin(origin) ? origin : null;
      } catch {
        // Right after a navigation the new page cannot run code yet.
        await wait(200);
      }
    }
    return null;
  },
  capture: (label) => capture(evaluate, label),
  onNavigated(listener) {
    chrome.devtools.network.onNavigated.addListener(listener);
    return () => chrome.devtools.network.onNavigated.removeListener(listener);
  },
};
