import { isOmitted, type Node } from "../core/model.ts";
import { REASON_TEXT, summarize, TYPE_TEXT } from "../core/report.ts";
import { visible } from "../core/text.ts";

/** Long lists are cut on screen only. Files have everything. */
const SHOWN = 200;

/** A stored value as text. JSON is shown as a tree. */
export function NodeView({ node }: { node: Node }) {
  if (isOmitted(node)) {
    return <span className="omitted">{TYPE_TEXT[node.type]}: {REASON_TEXT[node.omitted]}</span>;
  }
  if (node.type === "encoded") return <NodeView node={node.value} />;
  if (node.type === "object" || node.type === "array") {
    const rows = node.type === "object"
      ? node.members.map(({ name, value }) => [visible(name), value] as const)
      : node.items.map((value, index) => [String(index), value] as const);
    if (!rows.length) return <span>{node.type === "object" ? "{}" : "[]"}</span>;
    return (
      <ul className="tree">
        {rows.slice(0, SHOWN).map(([name, value]) => (
          <li key={name}>
            <span className="name">{name}</span>: <NodeView node={value} />
          </li>
        ))}
        {rows.length > SHOWN && <li>{rows.length - SHOWN} more</li>}
      </ul>
    );
  }
  return <span className={`value ${node.type}`}>{summarize(node, 2_000)}</span>;
}
