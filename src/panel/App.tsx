import { useEffect, useMemo, useState } from "react";
import { compareSnapshots } from "../core/compare.ts";
import type { Snapshot } from "../core/model.ts";
import { ComparisonView } from "./ComparisonView.tsx";
import { ExportDialog, type ExportTarget } from "./ExportDialog.tsx";
import type { InspectedPage } from "./page.ts";
import { SlotCard, type SlotName } from "./SlotCard.tsx";
import { SnapshotView } from "./SnapshotView.tsx";

type View = "comparison" | SlotName;

export function App({ page }: { page: InspectedPage }) {
  /** Undefined while the page is being asked, null if it has no storage. */
  const [origin, setOrigin] = useState<string | null>();
  const [slots, setSlots] = useState<Record<SlotName, Snapshot | null>>({ before: null, after: null });
  const [view, setView] = useState<View>("comparison");
  const [target, setTarget] = useState<ExportTarget | null>(null);
  /** The pair of origins that the user agreed to compare. */
  const [agreed, setAgreed] = useState("");

  useEffect(() => {
    let latest = 0;
    const update = () => {
      const request = ++latest;
      setOrigin(undefined);
      void page.origin().then((value) => {
        if (request === latest) setOrigin(value);
      });
    };
    update();
    const stop = page.onNavigated(update);
    return () => {
      latest = -1;
      stop();
    };
  }, [page]);

  const { before, after } = slots;
  const comparison = useMemo(
    () => (before && after ? compareSnapshots(before, after) : null),
    [before, after],
  );
  const pair = before && after && before.origin !== after.origin ? `${before.origin} ${after.origin}` : "";
  const set = (name: SlotName, snapshot: Snapshot | null) => {
    const next = { ...slots, [name]: snapshot };
    setSlots(next);
    if (next.before && next.after) setView("comparison");
    else if (snapshot) setView(name);
    else setView(next.before ? "before" : next.after ? "after" : "comparison");
  };
  const shown = view === "comparison" ? null : slots[view];

  return (
    <>
      <header className="top">
        <h1>State Diff</h1>
        <p>
          Inspected origin:{" "}
          {origin ? <code>{origin}</code>
            : <em>{origin === null ? "this page has no readable storage" : "reading…"}</em>}
        </p>
      </header>
      <main>
        <div className="slots">
          {(["before", "after"] as const).map((name) => (
            <SlotCard
              key={name}
              name={name}
              snapshot={slots[name]}
              origin={origin ?? null}
              page={page}
              onChange={(snapshot) => set(name, snapshot)}
              onSave={(snapshot) => setTarget({ kind: "snapshot", snapshot })}
            />
          ))}
        </div>

        {(before || after) && (
          <nav aria-label="Result">
            {(["comparison", "before", "after"] as const).map((name) => (
              <button
                key={name}
                type="button"
                aria-current={view === name ? "page" : undefined}
                disabled={name === "comparison" ? !comparison : !slots[name]}
                onClick={() => setView(name)}
              >
                {name === "comparison" ? "Comparison" : name === "before" ? "Before" : "After"}
              </button>
            ))}
          </nav>
        )}

        {!before && !after && (
          <section className="intro">
            <p>
              Capture the storage of this page, run your migration, and capture it again. The
              differences appear here.
            </p>
            <p>
              Nothing is changed in the page and nothing leaves this panel until you save a file.
              Cookies are never read, and values that look like credentials or personal data are not
              collected.
            </p>
          </section>
        )}
        {shown && <SnapshotView snapshot={shown} />}
        {view === "comparison" && before && after && comparison && (
          pair && agreed !== pair ? (
            <section className="warning">
              <h2>The snapshots are from different origins</h2>
              <p>
                <code>{before.origin}</code> and <code>{after.origin}</code> have separate storage.
                Compare them only if they run the same application.
              </p>
              <button type="button" onClick={() => setAgreed(pair)}>Compare anyway</button>
            </section>
          ) : (
            <ComparisonView
              comparison={comparison}
              onExport={() => setTarget({ kind: "report", before, after, comparison })}
            />
          )
        )}
      </main>
      {target && <ExportDialog target={target} onClose={() => setTarget(null)} />}
    </>
  );
}
