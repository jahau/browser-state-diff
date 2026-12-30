/**
 * Opens the built extension in the real DevTools of Playwright's Chromium.
 *
 * Playwright hides DevTools windows, so this file talks to them over the DevTools protocol.
 */
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type BrowserContext, type Page } from "@playwright/test";

interface Target {
  type: string;
  url: string;
  title: string;
  webSocketDebuggerUrl: string;
}

export class Connection {
  private readonly socket: WebSocket;
  private readonly pending = new Map<number, (message: { result?: unknown; error?: { message: string } }) => void>();
  private last = 0;

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(String(data)) as { id?: number; result?: unknown };
      if (message.id) this.pending.get(message.id)?.(message);
    };
  }

  static async to(target: Target): Promise<Connection> {
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = reject;
    });
    return new Connection(socket);
  }

  send<T>(method: string, params: object = {}): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = ++this.last;
      this.pending.set(id, ({ result, error }) => {
        this.pending.delete(id);
        if (error) reject(new Error(`${method}: ${error.message}`));
        else resolve(result as T);
      });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate<T>(expression: string): Promise<T> {
    const { result, exceptionDetails } = await this.send<{
      result: { value: T };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    }>("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  close(): void {
    this.socket.close();
  }
}

export async function until<T>(what: string, read: () => Promise<T | undefined | false | null>): Promise<T> {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const value = await read().catch(() => undefined);
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

const NAMES = `(element) => (element.getAttribute("aria-label") ?? element.textContent).trim()`;

/** The State Diff panel, driven by what a user sees: names of buttons and text. */
export class Panel {
  readonly devtools: Connection;
  readonly frame: Connection;
  private readonly downloads: string;

  constructor(devtools: Connection, frame: Connection, downloads: string) {
    this.devtools = devtools;
    this.frame = frame;
    this.downloads = downloads;
  }

  text(): Promise<string> {
    return this.frame.evaluate("document.body.innerText");
  }

  async waitFor(text: string): Promise<void> {
    await until(`"${text}" in the panel`, async () => (await this.text()).includes(text));
  }

  /** Clicks the button or checkbox with this name, inside the section with this heading. */
  async click(name: string, section = ""): Promise<void> {
    await until(`button "${name}"`, () => this.frame.evaluate<boolean>(`(() => {
      const name = ${NAMES};
      const heading = ${JSON.stringify(section)};
      const scope = document.querySelector("dialog[open]") ?? (heading
        ? [...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === heading)
        : document);
      const element = [...(scope?.querySelectorAll("button, label") ?? [])]
        .find((e) => name(e).startsWith(${JSON.stringify(name)}) && !e.disabled);
      element?.click();
      return Boolean(element);
    })()`));
  }

  async capture(slot: "Before" | "After"): Promise<void> {
    await this.click("Capture", slot);
    await until(`${slot} is captured`, () => this.frame.evaluate<boolean>(`(() => {
      const section = [...document.querySelectorAll("section.slot")]
        .find((s) => s.querySelector("h2").textContent === ${JSON.stringify(slot)});
      return section.getAttribute("aria-busy") === "false" && Boolean(section.querySelector("input[type=text]"));
    })()`));
  }

  /** Types a label for a snapshot. */
  async label(slot: "Before" | "After", text: string): Promise<void> {
    await this.frame.evaluate(`(() => {
      const section = [...document.querySelectorAll("section.slot")]
        .find((s) => s.querySelector("h2").textContent === ${JSON.stringify(slot)});
      const field = section.querySelector("input[type=text]");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, ${JSON.stringify(text)});
      field.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
  }

  /** Presses the save button and reads the file that the browser wrote. */
  async save(): Promise<{ name: string; content: string }> {
    for (const name of await readdir(this.downloads)) await rm(join(this.downloads, name));
    await this.click("Save ");
    return until("the saved file", async () => {
      const [name] = (await readdir(this.downloads)).filter((file) => !file.endsWith(".crdownload"));
      if (!name) return null;
      const content = await readFile(join(this.downloads, name), "utf8");
      return content.endsWith("\n") ? { name, content } : null;
    });
  }

  /** Chooses a file in the hidden file field, as the file picker would. */
  async open(slot: "Before" | "After", name: string, content: string): Promise<void> {
    await this.frame.evaluate(`(() => {
      const field = document.querySelector('input[aria-label="Snapshot file for ${slot}"]');
      const files = new DataTransfer();
      files.items.add(new File([${JSON.stringify(content)}], ${JSON.stringify(name)}));
      field.files = files.files;
      field.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
  }
}

export interface Session {
  context: BrowserContext;
  page: Page;
  openPanel(): Promise<Panel>;
  close(): Promise<void>;
}

export async function launch(port: number, size = "1280,900"): Promise<Session> {
  const extension = new URL("../../dist", import.meta.url);
  const path = process.platform === "win32" ? extension.pathname.slice(1) : extension.pathname;
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    viewport: null,
    args: [
      `--disable-extensions-except=${path}`, `--load-extension=${path}`,
      "--auto-open-devtools-for-tabs", `--remote-debugging-port=${port}`, `--window-size=${size}`,
    ],
  });
  const targets = async () =>
    (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as Target[];
  const connections: Connection[] = [];
  const connect = async (target: Target) => {
    const connection = await Connection.to(target);
    connections.push(connection);
    return connection;
  };
  const downloads = await mkdtemp(join(tmpdir(), "state-diff-downloads-"));
  const version = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()) as Target;
  const browser = await connect(version);
  await browser.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  // The first tab was there before the extension. A new one gets DevTools with the extension.
  const page = await context.newPage();
  return {
    context,
    page,
    async openPanel() {
      const address = page.url().replace(/^https?:\/\//, "");
      const window = await until("DevTools", async () =>
        (await targets()).find((t) => t.url.startsWith("devtools://") && t.title.includes(address)));
      const devtools = await connect(window);
      await until("the State Diff tab", () => devtools.evaluate<boolean>(`(async () => {
        const UI = await import("./ui/legacy/legacy.js");
        const id = [...UI.ViewManager.ViewManager.instance().views.keys()]
          .find((view) => view.startsWith("chrome-extension://"));
        if (id) await UI.InspectorView.InspectorView.instance().showPanel(id);
        return Boolean(id);
      })()`));
      const frame = await until("the panel", async () =>
        (await targets()).find((t) => t.url.endsWith("/panel.html")));
      const panel = new Panel(devtools, await connect(frame), downloads);
      await panel.waitFor("State Diff");
      return panel;
    },
    async close() {
      for (const connection of connections) connection.close();
      await context.close();
      await rm(downloads, { recursive: true, force: true });
    },
  };
}
