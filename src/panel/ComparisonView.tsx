import { Fragment, useState } from "react";
import {
  count, STATUSES, verdict, type Change, type Comparison, type EntryResult, type Status,
} from "../core/compare.ts";
import { AREAS } from "../core/model.ts";
import { AREA_TITLES, VERDICTS } from "../core/report.ts";
import { formatPath, visible } from "../core/text.ts";
import { NodeView } from "./NodeView.tsx";

const LABELS: Record<Status, [sign: string, text: string]> = {
  added: ["+", "Added"],
  removed: ["−", "Removed"],
  changed: ["~", "Changed"],
  "not-compared": ["?", "Not compared"],
  unchanged: ["=", "Unchanged"],
};
const SHOWN = 200;

const Badge = ({ status }: { status: Status }) => (
  <span className={`badge ${status}`}>
    <span aria-hidden="true">{LABELS[status][0]}</span> {LABELS[status][1]}
  </span>
);

/** Lets a long path break after a dot instead of inside a name. */
const PathText = ({ text }: { text: string }) =>
  text.split(/(?<=\.)/).map((part, index) => <Fragment key={index}>{part}<wbr /></Fragment>);

function ChangeRow({ change }: { change: Change }) {
  return (
    <tr>
      <th scope="row"><code><PathText text={visible(formatPath(change.path)) || "(whole value)"} /></code></th>
      <td><Badge status={change.kind} /></td>
      <td>{change.before ? <NodeView node={change.before} /> : "–"}</td>
      <td>{change.after ? <NodeView node={change.after} /> : "–"}</td>
    </tr>
  );
}

function Entry({ entry }: { entry: EntryResult }) {
  return (
    <details className="entry" open={entry.status === "changed"}>
      <summary>
        <Badge status={entry.status} /> <span className="name">{visible(entry.name) || "(empty name)"}</span>
      </summary>
      {entry.changes.length ? (
        <table>
          <thead>
            <tr><th scope="col">Path</th><th scope="col">Change</th><th scope="col">Before</th><th scope="col">After</th></tr>
          </thead>
          <tbody>
            {entry.changes.slice(0, SHOWN).map((change) => (
              <ChangeRow key={formatPath(change.path)} change={change} />
            ))}
          </tbody>
        </table>
      ) : (
        <NodeView node={(entry.after ?? entry.before) as NonNullable<EntryResult["after"]>} />
      )}
      {entry.changes.length > SHOWN && (
        <p>{entry.changes.length - SHOWN} more. The JSON report has all of them.</p>
      )}
    </details>
  );
}

export function ComparisonView({ comparison, onExport }: { comparison: Comparison; onExport: () => void }) {
  const [all, setAll] = useState(false);
  const result = verdict(comparison);
  const counts = count(AREAS.flatMap((area) => comparison[area].entries));
  return (
    <>
      <section className={`verdict ${result}`} aria-live="polite">
        <h2>{VERDICTS[result]}</h2>
        <ul>
          {STATUSES.filter((status) => counts[status]).map((status) => (
            <li key={status}><Badge status={status} /> {counts[status]}</li>
          ))}
        </ul>
        <button type="button" className="primary" onClick={onExport}>Export report…</button>
      </section>
      <label className="filter">
        <input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} />{" "}
        Show unchanged entries
      </label>
      {AREAS.map((area) => {
        const { complete, entries } = comparison[area];
        const shown = entries.filter((entry) => all || entry.status !== "unchanged");
        return (
          <section key={area} className="area">
            <h2>{AREA_TITLES[area]} <small>{shown.length}</small></h2>
            {!complete && <p className="note">Not everything could be read, so entries may be missing here.</p>}
            {!shown.length && complete && (
              <p className="empty">{entries.length ? "No differences" : "Empty in both snapshots"}</p>
            )}
            {shown.map((entry) => <Entry key={entry.name} entry={entry} />)}
          </section>
        );
      })}
    </>
  );
}
