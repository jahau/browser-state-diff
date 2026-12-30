import { AREAS, type Snapshot } from "../core/model.ts";
import { AREA_TITLES } from "../core/report.ts";
import { visible } from "../core/text.ts";
import { NodeView } from "./NodeView.tsx";

export function SnapshotView({ snapshot }: { snapshot: Snapshot }) {
  return (
    <>
      {AREAS.map((area) => (
        <section key={area} className="area">
          <h2>{AREA_TITLES[area]} <small>{snapshot[area].entries.length}</small></h2>
          {!snapshot[area].entries.length && (
            <p className="empty">{snapshot[area].complete ? "Empty" : "Not read"}</p>
          )}
          {snapshot[area].entries.map(({ name, value }) => (
            <details key={name} className="entry">
              <summary><span className="name">{visible(name) || "(empty name)"}</span></summary>
              <NodeView node={value} />
            </details>
          ))}
        </section>
      ))}
    </>
  );
}
