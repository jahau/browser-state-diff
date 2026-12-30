/**
 * Runs in the inspected page. It is built to one string, see vite.config.ts.
 *
 * It only reads. It never touches cookies, and it hands over nothing that privacy.ts finds
 * sensitive. IndexedDB records are counted, not read.
 */
import { LIMITS } from "../core/limits.ts";
import {
  byName, FORMAT_VERSION, SNAPSHOT_FORMAT, type Area, type Member, type Node, type Snapshot,
} from "../core/model.ts";
import { redactSnapshot } from "../core/privacy.ts";
import { fromText, newBudget, type Budget } from "../core/values.ts";

const errorName = (error: unknown) =>
  error instanceof DOMException || error instanceof Error ? error.name : "unknown error";

function readStorage(open: () => Storage, budget: Budget): Area {
  try {
    const storage = open();
    // Calls through the prototype: a page may have a stored key named "getItem".
    const { key, getItem } = Storage.prototype;
    const names: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const name = key.call(storage, i);
      if (name !== null) names.push(name);
    }
    names.sort();
    const entries = names.slice(0, LIMITS.entries).map((name): Member => {
      const text = getItem.call(storage, name);
      return { name, value: text === null ? { type: "string", omitted: "unreadable" } : fromText(text, 0, budget) };
    });
    return names.length > LIMITS.entries
      ? { complete: false, note: `Only the first ${LIMITS.entries} keys were read.`, entries }
      : { complete: true, entries };
  } catch (error) {
    return { complete: false, note: `The browser refused access (${errorName(error)}).`, entries: [] };
  }
}

const number = (value: number): Node => ({ type: "number", value: String(value) });
const boolean = (value: boolean): Node => ({ type: "boolean", value });
const object = (members: Record<string, Node>): Node => ({
  type: "object",
  members: Object.entries(members).map(([name, value]) => ({ name, value })).sort(byName),
});
const keyPath = (path: string | string[] | null): Node =>
  path === null ? { type: "null" }
    : typeof path === "string" ? { type: "string", value: path }
      : { type: "array", items: Array.from(path, (value) => ({ type: "string", value })) };
const named = <T extends { name: string }>(items: T[], describe: (item: T) => Node): Node =>
  items.length > LIMITS.stores
    ? { type: "object", omitted: "too-many" }
    : { type: "object", members: items.map((item) => ({ name: item.name, value: describe(item) })).sort(byName) };

/** Only possible while the transaction is active. */
const describeStore = (store: IDBObjectStore): Record<string, Node> => ({
  autoIncrement: boolean(store.autoIncrement),
  indexes: named(Array.from(store.indexNames, (name) => store.index(name)), (index) =>
    object({
      keyPath: keyPath(index.keyPath),
      multiEntry: boolean(index.multiEntry),
      unique: boolean(index.unique),
    })),
  keyPath: keyPath(store.keyPath),
  records: { type: "number", omitted: "unreadable" },
});

/**
 * Reads the structure of one database. Resolves to null if the database no longer exists: opening
 * a missing database would create it, so that attempt is aborted, which leaves nothing behind.
 */
function readDatabase(name: string): Promise<Node | null> {
  return new Promise((resolve) => {
    let database: IDBDatabase | undefined;
    let missing = false;
    const finish = (result: Node | null) => {
      clearTimeout(timer);
      database?.close();
      database = undefined;
      resolve(result);
    };
    const unreadable = () => finish(missing ? null : { type: "object", omitted: "unreadable" });
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      unreadable();
    }, LIMITS.databaseMs);
    const request = indexedDB.open(name); // no version, so an existing database is not upgraded
    request.onupgradeneeded = () => {
      missing = true;
      request.transaction?.abort();
    };
    request.onerror = (event) => {
      event.preventDefault();
      unreadable();
    };
    request.onsuccess = () => {
      if (late) return request.result.close();
      database = request.result;
      const { version, objectStoreNames } = database;
      // Do not stand in the way if the page upgrades or deletes the database right now.
      database.onversionchange = () => unreadable();
      if (objectStoreNames.length === 0) {
        return finish(object({ stores: { type: "object", members: [] }, version: number(version) }));
      }
      try {
        const transaction = database.transaction(objectStoreNames, "readonly");
        const stores = Array.from(objectStoreNames, (name) => {
          const store = transaction.objectStore(name);
          const description = describeStore(store);
          const counting = store.count();
          counting.onsuccess = () => {
            description.records = number(counting.result);
          };
          return { name, description };
        });
        const done = () =>
          finish(object({
            stores: named(stores, ({ description }) => object(description)),
            version: number(version),
          }));
        transaction.oncomplete = done;
        transaction.onabort = done;
      } catch {
        unreadable();
      }
    };
  });
}

async function readDatabases(): Promise<Area> {
  try {
    if (typeof indexedDB.databases !== "function") {
      return { complete: false, note: "This browser cannot list databases.", entries: [] };
    }
    const names = (await indexedDB.databases()).map(({ name }) => name).filter((name) => name !== undefined).sort();
    const entries: Member[] = [];
    for (const name of names.slice(0, LIMITS.entries)) {
      const value = await readDatabase(name);
      if (value) entries.push({ name, value });
    }
    return names.length > LIMITS.entries
      ? { complete: false, note: `Only the first ${LIMITS.entries} databases were read.`, entries }
      : { complete: true, entries };
  } catch (error) {
    return { complete: false, note: `The browser refused access (${errorName(error)}).`, entries: [] };
  }
}

export async function collect(label: string): Promise<Snapshot> {
  const budget = newBudget();
  return redactSnapshot({
    format: SNAPSHOT_FORMAT,
    version: FORMAT_VERSION,
    origin: location.origin,
    label,
    values: "included",
    localStorage: readStorage(() => window.localStorage, budget),
    sessionStorage: readStorage(() => window.sessionStorage, budget),
    indexedDB: await readDatabases(),
  });
}

/**
 * DevTools cannot wait for a promise in the page, so the result waits under a symbol that the
 * panel picks a random name for. The panel deletes it as soon as it has the result.
 */
export function start(id: string, label: string): string {
  const key = Symbol.for(id);
  const store = window as unknown as Record<symbol, string>;
  const put = (value: string) =>
    Object.defineProperty(store, key, { value, configurable: true, enumerable: false });
  put("");
  // If the panel gave up and removed the entry, a late result must not bring it back.
  const answer = (value: object) => key in store && put(JSON.stringify(value));
  collect(label).then(
    (snapshot) => answer({ snapshot: JSON.stringify(snapshot) }),
    (error: unknown) => answer({ error: errorName(error) }),
  );
  return location.origin;
}
