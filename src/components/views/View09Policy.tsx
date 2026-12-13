import { useMemo } from "react";
import { epochAt, type RunResult } from "../../engine/simulator";
import { formatCost, routeFromTrees } from "../../engine/routing";
import { fmtNA, fmtPct, lossRatio } from "../../engine/queueing";
import { useApp, useRunFor, useSim } from "../../state/hooks";
import { ALGORITHMS, ALGORITHM_LABELS, type Algorithm } from "../../types/model";
import { ALGO_COLOR, INK, STATUS } from "../../viz/palette";
import { AlgoGlyph, Panel, fmtInt } from "../ui";
import { niceScale } from "../../viz/scale";

type Series = (number | null)[];

function lossSeries(run: RunResult): Series {
  const F = run.flows.length;
  const out: Series = [];
  for (let b = 0; b < run.nBins; b++) {
    let g = 0;
    let d = 0;
    for (let f = 0; f < F; f++) {
      g += run.f.generated[b * F + f];
      d += run.f.dropped[b * F + f];
    }
    const r = lossRatio(d, g);
    out.push(r === null ? null : r * 100);
  }
  return out;
}

function Spark(props: { values: Series; binSec: number; duration: number; yMax: number; color: string; t: number; markers: { time: number; type: string }[]; label: string; unit: string }) {
  const W = 380;
  const H = 120;
  const L = 40;
  const B = 16;
  const x = (s: number) => L + (s / props.duration) * (W - L - 6);
  const y = (v: number) => 6 + (1 - v / props.yMax) * (H - B - 6);
  const segs: string[] = [];
  let cur = "";
  props.values.forEach((v, i) => {
    const tx = (i + 1) * props.binSec;
    if (v === null) {
      if (cur) segs.push(cur);
      cur = "";
      return;
    }
    cur += `${cur ? "L" : "M"}${x(tx).toFixed(1)} ${y(Math.min(v, props.yMax)).toFixed(1)} `;
  });
  if (cur) segs.push(cur);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={props.label}>
      <line x1={L} x2={W - 6} y1={y(0)} y2={y(0)} stroke={INK.axis} />
      <line x1={L} x2={W - 6} y1={y(props.yMax)} y2={y(props.yMax)} stroke={INK.grid} />
      <line x1={L} x2={W - 6} y1={y(props.yMax / 2)} y2={y(props.yMax / 2)} stroke={INK.grid} />
      <text x={L - 4} y={y(0) + 3} textAnchor="end" className="svg-tick">0</text>
      <text x={L - 4} y={y(props.yMax) + 4} textAnchor="end" className="svg-tick">{props.yMax}</text>
      <text x={L - 4} y={y(props.yMax / 2) + 3} textAnchor="end" className="svg-tick">{props.yMax / 2}</text>
      {props.markers.map((m, i) => (
        <line key={i} x1={x(m.time)} x2={x(m.time)} y1={6} y2={y(0)} stroke={m.type === "link_cut" ? STATUS.critical : m.type === "link_recover" ? STATUS.good : STATUS.warning} strokeDasharray="3 3" strokeWidth={1} />
      ))}
      {segs.map((d, i) => <path key={i} d={d} fill="none" stroke={props.color} strokeWidth={1.8} />)}
      <line x1={x(props.t)} x2={x(props.t)} y1={4} y2={y(0)} stroke={INK.primary} strokeWidth={1} />
      <text x={W - 6} y={H - 3} textAnchor="end" className="svg-tick">{props.duration} s</text>
      <text x={L} y={H - 3} className="svg-tick">0 s</text>
    </svg>
  );
}

export function View09Policy() {
  const { scenario, t } = useSim();
  const source = useApp((s) => s.source);
  const destination = useApp((s) => s.destination);
  const current = useApp((s) => s.algorithm);
  const runs: Record<Algorithm, RunResult> = {
    dijkstra: useRunFor("dijkstra"),
    "bellman-ford": useRunFor("bellman-ford"),
    adaptive: useRunFor("adaptive"),
  };

  const rows = useMemo(
    () =>
      ALGORITHMS.map((al) => {
        const r = runs[al];
        const route = routeFromTrees(epochAt(r, t).trees, source, destination);
        return { al, r, route, loss: lossSeries(r) };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [runs.dijkstra, runs["bellman-ford"], runs.adaptive, t, source, destination],
  );

  const metrics = [
    { key: "p95", label: "P95 delivered latency", unit: "ms", get: (x: (typeof rows)[number]) => x.r.series.p95 },
    { key: "thr", label: "Delivered throughput", unit: "Mbps", get: (x: (typeof rows)[number]) => x.r.series.throughputMbps },
    { key: "loss", label: "Loss per interval", unit: "%", get: (x: (typeof rows)[number]) => x.loss },
  ];
  const markers = runs.dijkstra.markers.filter((m) => m.type !== "adaptive");

  return (
    <Panel
      id="view-09"
      view="09"
      title="Policy & scenario evidence"
      subtitle={<>All three policies on the <b>same topology, traffic trace and seed</b>. Arrivals come from per-flow seeded streams shared by every policy. Whole-run statistics. The adaptive heuristic is experimental.</>}
      units={["cost: unitless", "P95: ms", "loss: %", "throughput: Mbps", "msgs: count"]}
    >
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Policy</th>
              <th scope="col" className="num">Route cost {source}→{destination} @ t</th>
              <th scope="col" className="num">P50 (ms)</th>
              <th scope="col" className="num">P95 (ms)</th>
              <th scope="col" className="num">Loss % (Σdrop/Σgen)</th>
              <th scope="col" className="num">Throughput (Mbps)</th>
              <th scope="col" className="num">Modeled msgs</th>
              <th scope="col" className="num">Route changes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ al, r, route }) => (
              <tr key={al} className={al === current ? "row-hl" : ""}>
                <th scope="row"><span className="inline-flex items-center gap-2"><AlgoGlyph algorithm={al} />{ALGORITHM_LABELS[al]}</span></th>
                <td className="num">{route.reachable ? formatCost(route.cost, route.cost % 1 ? 1 : 0) : <span className="text-crit">Unreachable (N/A)</span>}</td>
                <td className="num">{fmtNA(r.totals.p50Ms, 1)}</td>
                <td className="num">{fmtNA(r.totals.p95Ms, 1)}</td>
                <td className="num">{fmtPct(lossRatio(r.totals.dropped, r.totals.generated), 2)} <span className="text-muted">({fmtInt(r.totals.dropped)}/{fmtInt(r.totals.generated)})</span></td>
                <td className="num">{r.totals.throughputMbps.toFixed(2)}</td>
                <td className="num">{fmtInt(r.totals.controlMessages)}</td>
                <td className="num">{r.epochs.length - 1}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="table-note">
        P50/P95 come from all delivered-packet samples of the run, never averaged across intervals. Throughput = delivered bits ÷ {scenario.durationSec} s.
        In-flight packets at the horizon are excluded from loss. Dijkstra and Bellman-Ford install identical routes (C4), so only their modeled message counts differ.
      </p>

      <div className="small-multiples" role="group" aria-label="Small multiples: rows are metrics, columns are policies; each row shares one y scale">
        <div />
        {ALGORITHMS.map((al) => (
          <div key={al} className="sm-head"><AlgoGlyph algorithm={al} /> {ALGORITHM_LABELS[al].split(" (")[0]}</div>
        ))}
        {metrics.map((m) => {
          const yMax = niceScale(Math.max(0, ...rows.flatMap((x) => m.get(x).filter((v): v is number => v !== null))), 2).max;
          return [
            <div key={`${m.key}-l`} className="sm-row-label">{m.label}<br /><span className="unit-badge">{m.unit}</span></div>,
            ...rows.map((x) => (
              <Spark key={`${m.key}-${x.al}`} values={m.get(x)} binSec={x.r.binSec} duration={scenario.durationSec} yMax={yMax} color={ALGO_COLOR[x.al]} t={t} markers={markers}
                label={`${m.label} over time for ${ALGORITHM_LABELS[x.al]}, scale 0 to ${yMax} ${m.unit}`} unit={m.unit} />
            )),
          ];
        })}
      </div>
    </Panel>
  );
}
