import { useId, useRef, useState } from "react";
import { LIMITS } from "../core/limits.ts";
import { AREAS, type Snapshot } from "../core/model.ts";
import { plural } from "../core/text.ts";
import { openSnapshot } from "./files.ts";
import type { InspectedPage } from "./page.ts";

export type SlotName = "before" | "after";
export const SLOT_TITLES: Record<SlotName, string> = { before: "Before", after: "After" };

interface Props {
  name: SlotName;
  snapshot: Snapshot | null;
  origin: string | null;
  page: InspectedPage;
  onChange: (snapshot: Snapshot | null) => void;
  onSave: (snapshot: Snapshot) => void;
}

export function SlotCard({ name, snapshot, origin, page, onChange, onSave }: Props) {
  const title = SLOT_TITLES[name];
  const id = useId();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async (read: () => Promise<Snapshot>) => {
    setBusy(true);
    setError("");
    try {
      onChange(await read());
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The snapshot could not be read.");
    } finally {
      setBusy(false);
    }
  };

  const problems = snapshot ? AREAS.filter((area) => !snapshot[area].complete) : [];
  return (
    <section className="slot" aria-labelledby={id} aria-busy={busy}>
      <h2 id={id}>{title}</h2>
      {snapshot ? (
        <>
          <label>
            Label{" "}
            <input
              type="text"
              value={snapshot.label}
              maxLength={LIMITS.labelLength}
              onChange={(event) => onChange({ ...snapshot, label: event.target.value })}
            />
          </label>
          <p>
            <code>{snapshot.origin}</code>
          </p>
          <p>
            {plural(snapshot.localStorage.entries.length, "local key")},{" "}
            {plural(snapshot.sessionStorage.entries.length, "session key")},{" "}
            {plural(snapshot.indexedDB.entries.length, "database")}
          </p>
          {snapshot.values === "omitted" && (
            <p className="note">Saved without its values, so many of them cannot be compared.</p>
          )}
          {problems.map((area) => (
            <p key={area} className="note">{area}: {snapshot[area].note ?? "not read completely"}</p>
          ))}
        </>
      ) : (
        <p className="empty">No snapshot yet</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button
          type="button"
          className={snapshot ? "" : "primary"}
          disabled={busy || !origin}
          onClick={() => void load(() => page.capture(snapshot?.label ?? title))}
        >
          {busy ? "Reading…" : snapshot ? "Capture again" : "Capture"}
        </button>
        <button type="button" disabled={busy} onClick={() => file.current?.click()}>Open file…</button>
        {snapshot && (
          <>
            <button type="button" onClick={() => onSave(snapshot)}>Save…</button>
            <button type="button" onClick={() => onChange(null)}>Clear</button>
          </>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label={`Snapshot file for ${title}`}
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          if (chosen) void load(() => openSnapshot(chosen));
        }}
      />
    </section>
  );
}
