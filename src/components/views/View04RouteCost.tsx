import { useEffect, useMemo, useState } from "react";
import { buildGraph, kCheapestPaths } from "../../engine/routing";
import { actions, useApp, useSim } from "../../state/hooks";
import { INK, SERIES } from "../../viz/palette";
import { Empty, Panel } from "../ui";
import { niceScale } from "../../viz/scale";

const fmt = (v: number) => (v % 1 ? v.toFixed(1) : String(v));

export function View04RouteCost() {
  const { topology, epoch } = useSim();
  const source = useApp((s) => s.source);
  const destination = useApp((s) => s.destination);
  const overrides = useApp((s) => s.costOverrides);
  const selectedEdge = useApp((s) => s.selectedEdge);
  const a = actions();

  // Local slider values preview instantly; the (re-simulating) store update commits on release.
  const [draft, setDraft] = useState<Record<string, number>>({});
  useEffect(() => setDraft({}), [overrides, topology.id]);

  const weights = useMemo(() => {
    const w = { ...epoch.weights };
    for (const [id, v] of Object.entries(draft)) {
      const mult = epoch.baseCost[id] > 0 ? epoch.weights[id] / epoch.baseCost[id] : 1;
      w[id] = v * mult;
    }
    return w;
  }, [epoch, draft]);

  const paths = useMemo(() => {
    const links = topology.links.map((l) => ({ ...l, status: epoch.linkUp[l.id] ? ("up" as const) : ("down" as const) }));
    const g = buildGraph(topology.nodes.map((n) => n.id), links, weights);
    return kCheapestPaths(g, source, destination, 6);
  }, [topology, epoch, weights, source, destination]);

  const { max, ticks } = niceScale(Math.max(1, ...paths.map((p) => p.cost)) * 1.12);
  const sliderLinks = [...new Set(paths.slice(0, 3).flatMap((p) => p.links)), ...(selectedEdge && !paths.slice(0, 3).some((p) => p.links.includes(selectedEdge)) ? [selectedEdge] : [])];

  const commit = (id: string) => {
    if (draft[id] === undefined) return;
    const base = topology.links.find((l) => l.id === id)!.cost;
    a.setCostOverride(id, draft[id] === base ? null : draft[id]);
  };

  const BAR_X = 10;
  const BAR_W = 600;
  const ROW = 40;
  const h = paths.length * ROW + 34;

  return (
    <Panel
      id="view-04"
      view="04"
      title="Route-cost explorer"
      subtitle={<>Cheapest loop-free candidate paths {source} → {destination} on G<sub>t</sub>, ranked by total cost C(P) = Σ c<sub>e</sub></>}
      units={["C(P): unitless", "hops: count"]}
    >
      {paths.length === 0 ? (
        <Empty><b className="text-crit">Unreachable.</b> No path exists from {source} to {destination} at this time. Cost N/A, hops N/A.</Empty>
      ) : (
        <svg viewBox={`0 0 760 ${h}`} className="w-full" role="img" aria-label={`Bar chart of ${paths.length} candidate path costs. Best: ${paths[0].path.join("-")} cost ${fmt(paths[0].cost)}.`}>
          {ticks.map((tk) => {
            const x = BAR_X + (tk / max) * BAR_W;
            return (
              <g key={tk}>
                <line x1={x} x2={x} y1={16} y2={h - 22} stroke={tk === 0 ? INK.axis : INK.grid} strokeWidth={1} />
                <text x={x} y={h - 8} textAnchor="middle" className="svg-tick">{fmt(tk)}</text>
              </g>
            );
          })}
          <text x={BAR_X + BAR_W + 14} y={h - 8} className="svg-tick" textAnchor="start">cost</text>
          <text x={720} y={12} className="svg-tick" textAnchor="middle">hops</text>
          {paths.map((p, i) => {
            const y = 30 + i * ROW;
            const w = Math.max(0, (p.cost / max) * BAR_W);
            const best = i === 0;
            return (
              <g key={p.path.join("-")}>
                <title>{`${p.path.join(" → ")}: cost ${fmt(p.cost)}, ${p.hops} hops`}</title>
                <text x={BAR_X} y={y - 4} className={best ? "svg-label-strong" : "svg-label"}>{i + 1}. {p.path.join("-")}</text>
                <rect x={BAR_X} y={y} width={w} height={18} rx={4} fill={best ? SERIES[0] : "#5a6e7c"} />
                <text x={BAR_X + w + 6} y={y + 13} className="svg-value">{fmt(p.cost)}{best ? "  ← least cost" : ""}</text>
                <text x={720} y={y + 13} textAnchor="middle" className="svg-value">{p.hops}</text>
              </g>
            );
          })}
        </svg>
      )}

      <fieldset className="sliders">
        <legend>Link cost sliders (applies from t = 0 and re-runs the seeded simulation on release)</legend>
        {sliderLinks.map((id) => {
          const base = topology.links.find((l) => l.id === id)!.cost;
          const val = draft[id] ?? overrides[id] ?? base;
          return (
            <label key={id} className="slider-row">
              <span className="w-[76px] font-mono">{id}</span>
              <input
                type="range" min={0} max={30} step={1} value={val}
                aria-label={`Cost of link ${id}`}
                onChange={(e) => setDraft({ ...draft, [id]: Number(e.target.value) })}
                onPointerUp={() => commit(id)} onKeyUp={() => commit(id)} onBlur={() => commit(id)}
              />
              <span className="w-[64px] text-right font-mono">{fmt(val)}{val !== base && <span className="text-muted"> ({fmt(base)})</span>}</span>
            </label>
          );
        })}
        <button className="btn btn-sm mt-1" onClick={() => { setDraft({}); a.clearCostOverrides(); }} disabled={!Object.keys(overrides).length && !Object.keys(draft).length}>Reset costs</button>
      </fieldset>
    </Panel>
  );
}
