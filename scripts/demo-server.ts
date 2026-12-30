/** Serves the synthetic application in examples/planner on this computer only. */
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";

const TYPES: Record<string, string> = {
  "index.html": "text/html", "planner.css": "text/css", "planner.js": "text/javascript",
};

export const startDemo = (port: number): Promise<Server> =>
  new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      const name = new URL(request.url ?? "/", "http://localhost").pathname.slice(1) || "index.html";
      const type = Object.hasOwn(TYPES, name) ? TYPES[name] : undefined;
      if (!type) {
        response.writeHead(404).end();
        return;
      }
      void readFile(new URL(`../examples/planner/${name}`, import.meta.url)).then((body) =>
        response.writeHead(200, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" }).end(body));
    });
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });

if (import.meta.main ?? process.argv[1]?.endsWith("demo-server.ts")) {
  const port = Number(process.env.PORT ?? 4180);
  await startDemo(port);
  console.log(`Larkspur Planner: http://127.0.0.1:${port}`);
}
