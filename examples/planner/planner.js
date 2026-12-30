// Synthetic application with a storage migration. Every value here is invented.
const tasks = [
  { id: 1, title: "Order seeds", due: "2026-03-02", done: true },
  { id: 2, title: "Repair the greenhouse door", due: "2026-03-14", done: false },
  { id: 3, title: "Sow tomatoes", due: "2026-03-20", done: false },
  { id: 4, title: "Label the plant trays", due: "2026-04-01", done: false },
];

/** Opens a database, and creates its stores in `upgrade` if the version is new. */
const open = (name, version, upgrade) =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => upgrade(request.result, request.transaction);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const remove = (name) =>
  new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
  });

const createAttachments = (database) => {
  const store = database.createObjectStore("attachments", { keyPath: "id", autoIncrement: true });
  store.createIndex("byTask", "taskId");
  store.add({ taskId: 2, name: "door-hinge.jpg", size: 18432 });
  store.add({ taskId: 3, name: "sowing-calendar.pdf", size: 90112 });
};

export async function reset() {
  localStorage.clear();
  sessionStorage.clear();
  document.cookie = "planner_sid=; max-age=0; samesite=strict";
  await remove("planner");
}

/** Release 1 keeps everything except attachments in localStorage. */
export async function seed() {
  await reset();
  localStorage.setItem("planner.settings", JSON.stringify({
    theme: "dark", weekStart: "monday", reminderMinutes: 15, defaultList: "Garden",
  }));
  localStorage.setItem("planner.tasks", JSON.stringify(tasks));
  localStorage.setItem("planner.draft:riley@example.com", "Ask about twine");
  localStorage.setItem("planner.authToken", "demo-value-that-must-stay-in-the-page");
  sessionStorage.setItem("planner.filter", "open");
  document.cookie = "planner_sid=demo-cookie-that-must-stay-in-the-page; samesite=strict";
  (await open("planner", 1, createAttachments)).close();
}

/** Release 2 moves tasks to IndexedDB and groups the reminder settings. */
export async function migrate(broken) {
  const { reminderMinutes, ...settings } = JSON.parse(localStorage.getItem("planner.settings"));
  const old = JSON.parse(localStorage.getItem("planner.tasks"));
  const migrated = {
    ...settings,
    // The bug turns the number into text ...
    reminders: { enabled: true, minutesBefore: broken ? String(reminderMinutes) : reminderMinutes },
  };
  // ... forgets a setting ...
  if (broken) delete migrated.weekStart;
  localStorage.setItem("planner.settings", JSON.stringify(migrated));

  const database = await open("planner", 2, (db) => {
    const store = db.createObjectStore("tasks", { keyPath: "id" });
    // ... skips an index, and loses the last task.
    if (!broken) store.createIndex("byDue", "due");
    for (const task of broken ? old.slice(0, -1) : old) store.add(task);
  });
  database.close();
  localStorage.removeItem("planner.tasks");
  localStorage.setItem("planner.schema", "2");
}

async function readTasks() {
  const old = localStorage.getItem("planner.tasks");
  if (old) return JSON.parse(old);
  if (localStorage.getItem("planner.schema") !== "2") return [];
  const database = await open("planner", 2, () => {});
  return new Promise((resolve) => {
    const request = database.transaction("tasks").objectStore("tasks").getAll();
    request.onsuccess = () => {
      database.close();
      resolve(request.result);
    };
  });
}

async function render() {
  const release = localStorage.getItem("planner.schema") === "2" ? 2 : localStorage.length ? 1 : 0;
  const button = (id) => document.getElementById(id);
  document.getElementById("release").textContent = release ? `release ${release}` : "none";
  button("migrate").disabled = button("migrate-broken").disabled = release !== 1;
  document.getElementById("tasks").replaceChildren(
    ...(await readTasks()).map(({ title, due, done }) => {
      const item = document.createElement("li");
      item.textContent = `${title}, due ${due}${done ? " (done)" : ""}`;
      return item;
    }),
  );
}

const actions = { seed, migrate: () => migrate(false), "migrate-broken": () => migrate(true), reset };
for (const [id, action] of Object.entries(actions)) {
  document.getElementById(id).addEventListener("click", () => void action().then(render));
}
await render();
