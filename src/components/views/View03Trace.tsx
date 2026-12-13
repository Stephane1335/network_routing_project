import { useEffect, useMemo, useState } from "react";
import { bellmanFord, dijkstra, routeFromTrees } from "../../engine/routing";
import { actions, useApp, useSim } from "../../state/hooks";
import { ALGORITHM_LABELS } from "../../types/model";
import { Panel } from "../ui";

const fmtD = (d: number) => (Number.isFinite(d) ? (d % 1 ? d.toFixed(1) : String(d)) : "∞");

export function View03Trace() {
  const { run, epoch, algorithm, topology } = useSim();
  const source = useApp((s) => s.source);
  const destination = useApp((s) => s.destination);
  const selectedRouter = useApp((s) => s.selectedRouter);
  const a = actions();
  const isBF = algorithm === "bellman-ford";

  const trace = useMemo(() => (isBF ? { kind: "bf" as const, r: bellmanFord(epoch.graph, source) } : { kind: "dj" as const, r: dijkstra(epoch.graph, source) }), [epoch, source, isBF]);
  const total = trace.kind === "bf" ? trace.r.rounds.length : trace.r.steps.length;
  const [step, setStep] = useState(total);
  useEffect(() => setStep(total), [total, epoch, source]);
  const nodes = epoch.graph.nodes;

  const tableRouter = selectedRouter ?? source;
  const fwd = nodes.filter((d) => d !== tableRouter).map((d) => ({ d, r: routeFromTrees(epoch.trees, tableRouter, d) }));

  const firstEpoch = run.epochs[0];
  return (
    <Panel
      id="view-03"
      view="03"
      title="Algorithm trace & forwarding table"
      subtitle={<>{ALGORITHM_LABELS[algorithm]} from <b>{source}</b> on G<sub>t</sub> at t = {epoch.time.toFixed(1)} s ({epoch.cause}){algorithm === "adaptive" && " · trace uses congestion-reweighted costs"}</>}
      units={["cost: unitless", "rounds", "messages"]}
    >
      <div className="flex flex-wrap items-center gap-2 pb-2" role="group" aria-label="Trace stepper">
        <button className="btn btn-sm" onClick={() => setStep(0)} disabled={step === 0}>⏮ Start</button>
        <button className="btn btn-sm" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>‹ Prev</button>
        <button className="btn btn-sm" onClick={() => setStep(Math.min(total, step + 1))} disabled={step === total}>Next ›</button>
        <button className="btn btn-sm" onClick={() => setStep(total)} disabled={step === total}>End ⏭</button>
        <span className="text-[11px] text-muted" aria-live="polite">
          {trace.kind === "bf" ? `Round ${step} / ${total}` : `Settle step ${step} / ${total}`}
        </span>
      </div>

      <div className="table-wrap max-h-[260px]">
        <table className="data-table">
          <caption className="sr-only">Tentative distances from {source} per {trace.kind === "bf" ? "round" : "step"}</caption>
          <thead>
            <tr>
              <th scope="col">{trace.kind === "bf" ? "Round" : "Step"}</th>
              {trace.kind === "dj" && <th scope="col">Settled</th>}
              {nodes.map((n) => <th key={n} scope="col" className="num">{n}</th>)}
              {trace.kind === "bf" && <th scope="col" className="num">Msgs</th>}
            </tr>
          </thead>
          <tbody>
            {trace.kind === "dj" &&
              trace.r.steps.slice(0, step).map((s) => (
                <tr key={s.index}>
                  <td>{s.index}</td>
                  <td><b>{s.settled}</b></td>
                  {nodes.map((n) => {
                    const settledHere = n === s.settled;
                    const improved = s.relaxations.some((r) => r.to === n && r.improved);
                    const done = s.settledSet.includes(n) && !settledHere;
                    return (
                      <td key={n} className={`num ${settledHere ? "cell-settled" : improved ? "cell-improved" : done ? "cell-done" : ""}`}>
                        {settledHere ? "● " : improved ? "↓ " : ""}{fmtD(s.dist[n])}
                      </td>
                    );
                  })}
                </tr>
              ))}
            {trace.kind === "bf" &&
              trace.r.rounds.slice(0, step).map((r) => (
                <tr key={r.round}>
                  <td>{r.round}</td>
                  {nodes.map((n) => (
                    <td key={n} className={`num ${r.updated.includes(n) ? "cell-improved" : ""}`}>{r.updated.includes(n) ? "↓ " : ""}{fmtD(r.dist[n])}</td>
                  ))}
                  <td className="num">{r.messages}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p className="table-note">
        {trace.kind === "dj" ? "● settled this step · ↓ tentative distance improved · grey = already settled · ∞ = not yet reached / unreachable" : "↓ improved this round (advertises next round) · Msgs = modeled distance-vector messages (deg of each advertiser)"}
      </p>

      <div className="mt-3 grid gap-3 md:grid-cols-[1fr_auto]">
        <div className="table-wrap max-h-[220px]">
          <table className="data-table">
            <caption className="caption-top text-left">
              Forwarding table at router{" "}
              <select className="inline-select" value={tableRouter} onChange={(e) => a.selectRouter(e.target.value)} aria-label="Router whose forwarding table is shown">
                {topology.nodes.map((n) => <option key={n.id} value={n.id}>{n.id}</option>)}
              </select>
            </caption>
            <thead><tr><th scope="col">Destination</th><th scope="col">Next hop</th><th scope="col" className="num">Cost</th><th scope="col" className="num">Hops</th></tr></thead>
            <tbody>
              {fwd.map(({ d, r }) => (
                <tr key={d} className={d === destination ? "row-hl" : ""}>
                  <td>{d}</td>
                  <td>{r.reachable ? r.path![1] : <span className="text-crit">Unreachable</span>}</td>
                  <td className="num">{r.reachable ? fmtD(r.cost) : "N/A"}</td>
                  <td className="num">{r.hops ?? "N/A"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="mini-stats">
          <div><dt>Initial convergence</dt><dd>{firstEpoch.control.rounds} rounds · {firstEpoch.control.messages} msgs</dd></div>
          <div><dt>Latest change</dt><dd>{epoch === firstEpoch ? "none yet" : `${epoch.control.rounds} rounds · ${epoch.control.messages} msgs`}</dd></div>
          <div><dt>Model</dt><dd>{firstEpoch.control.model}</dd></div>
          <div><dt>Run total</dt><dd>{run.totals.controlMessages} msgs</dd></div>
        </dl>
      </div>
    </Panel>
  );
}
