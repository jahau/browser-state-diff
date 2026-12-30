import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Comparison } from "../core/compare.ts";
import type { Snapshot } from "../core/model.ts";
import { countUncertain, sanitizeSnapshot } from "../core/privacy.ts";
import { countUncertainInReport, createReport, toMarkdown } from "../core/report.ts";
import { serialize } from "../core/snapshot-file.ts";
import { plural } from "../core/text.ts";
import { fileName, saveFile } from "./files.ts";

export type ExportTarget =
  | { kind: "snapshot"; snapshot: Snapshot }
  | { kind: "report"; before: Snapshot; after: Snapshot; comparison: Comparison };

const PREVIEW = 20_000;

const countLeftOut = (target: ExportTarget) =>
  target.kind === "report"
    ? countUncertainInReport(target.comparison)
    : [...target.snapshot.localStorage.entries, ...target.snapshot.sessionStorage.entries]
        .reduce((sum, { value }) => sum + countUncertain(value), 0);

export function ExportDialog({ target, onClose }: { target: ExportTarget; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [format, setFormat] = useState<"md" | "json">("md");
  // Asked again for every file. The choice is never remembered.
  const [include, setInclude] = useState(false);
  const leftOut = useMemo(() => countLeftOut(target), [target]);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const file = useMemo(() => {
    const raw = include ? "with-values." : "";
    if (target.kind === "snapshot") {
      const snapshot = include ? target.snapshot : sanitizeSnapshot(target.snapshot);
      return {
        name: fileName(snapshot.label, `${raw}snapshot.json`),
        type: "application/json",
        content: serialize(snapshot),
      };
    }
    const report = createReport(target.before, target.after, include);
    return format === "md"
      ? { name: `state-diff.${raw}md`, type: "text/markdown", content: toMarkdown(report) }
      : { name: `state-diff.${raw}json`, type: "application/json", content: serialize(report) };
  }, [target, include, format]);

  return (
    <dialog ref={dialog} aria-labelledby={title} onClose={onClose}>
      <h2 id={title}>{target.kind === "snapshot" ? "Save snapshot" : "Export report"}</h2>
      {target.kind === "report" && (
        <fieldset>
          <legend>Format</legend>
          {(["md", "json"] as const).map((value) => (
            <label key={value}>
              <input type="radio" name="format" checked={format === value} onChange={() => setFormat(value)} />{" "}
              {value === "md" ? "Markdown" : "JSON"}
            </label>
          ))}
        </fieldset>
      )}
      {leftOut > 0 ? (
        <div className={include ? "warning" : "note"}>
          <p>
            {include
              ? `The file will contain ${plural(leftOut, "stored value")} from this page. Look through the file before you share it.`
              : `${plural(leftOut, "stored value")} will be left out, because ${leftOut === 1 ? "it" : "they"} might be private.`}
          </p>
          <label>
            <input type="checkbox" checked={include} onChange={(event) => setInclude(event.target.checked)} />{" "}
            Include stored values
          </label>
        </div>
      ) : (
        <p className="note">No values need to be left out.</p>
      )}
      <h3>What the file will contain</h3>
      <pre tabIndex={0} aria-label="File contents">
        {file.content.slice(0, PREVIEW)}
        {file.content.length > PREVIEW && "\n… the preview ends here"}
      </pre>
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() => {
            saveFile(file.name, file.content, file.type);
            dialog.current?.close();
          }}
        >
          Save {file.name}
        </button>
        <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
      </div>
    </dialog>
  );
}
