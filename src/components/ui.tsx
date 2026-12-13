import type { ReactNode } from "react";
import type { Topology } from "../types/model";
import { ALGO_COLOR, ALGO_SHAPE } from "../viz/palette";
import type { Algorithm } from "../types/model";

export function Panel(props: {
  id: string;
  view: string;
  title: string;
  subtitle?: ReactNode;
  units?: string[];
  badges?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={props.id} aria-labelledby={`${props.id}-title`} className={`panel flex min-w-0 flex-col ${props.className ?? ""}`}>
      <header className="panel-header">
        <div className="min-w-0">
          <p className="view-kicker">VIEW {props.view}</p>
          <h2 id={`${props.id}-title`} className="panel-title">{props.title}</h2>
          {props.subtitle && <p className="panel-subtitle">{props.subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {props.badges}
          {props.units?.map((u) => (
            <span key={u} className="unit-badge" title="Unit">{u}</span>
          ))}
        </div>
      </header>
      <div className="panel-body">{props.children}</div>
    </section>
  );
}

export function ProvenanceBadge({ topology }: { topology: Topology }) {
  const observed = topology.provenance === "topology-zoo";
  return (
    <span
      className={`prov-badge ${observed ? "prov-observed" : "prov-synthetic"}`}
      title={topology.provenanceNotes.join("\n")}
    >
      <span aria-hidden="true">{observed ? "◆" : "◇"}</span>
      {observed ? "Observed topology · synthetic load" : "Synthetic"}
    </span>
  );
}

export function AlgoGlyph({ algorithm, size = 10 }: { algorithm: Algorithm; size?: number }) {
  const c = ALGO_COLOR[algorithm];
  const s = size;
  return (
    <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden="true" className="inline-block shrink-0">
      {ALGO_SHAPE[algorithm] === "circle" && <circle cx="5" cy="5" r="4.2" fill={c} />}
      {ALGO_SHAPE[algorithm] === "square" && <rect x="1" y="1" width="8" height="8" rx="1.5" fill={c} />}
      {ALGO_SHAPE[algorithm] === "triangle" && <path d="M5 0.8 L9.4 9 H0.6 Z" fill={c} />}
    </svg>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty-note">{children}</p>;
}

export const fmtInt = (n: number) => n.toLocaleString("en-US");
