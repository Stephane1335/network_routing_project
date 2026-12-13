import { ChevronLeft, ChevronRight } from "lucide-react";
import { flowStats, queueStats } from "../../engine/simulator";
import { formatCost, routeFromTrees } from "../../engine/routing";
import { fmtNA, fmtPct, lossRatio, percentile } from "../../engine/queueing";
import { latencySamples } from "../../engine/simulator";
import { actions, useApp, useSim, WINDOW_SEC } from "../../state/hooks";
import { Empty, Panel } from "../ui";

/** Stage boundaries derived from scenario events: [0, first surge, first cut, first recovery]. */
function stageBounds(events: { type: string; time: number }[]): number[] {
  const first = (type: string) => events.filter((e) => e.type === type).map((e) => e.time).sort((a, b) => a - b)[0];
  return [0, first("surge") ?? Infinity, first("link_cut") ?? Infinity, first("link_recover") ?? Infinity];
}

export function View02Narrative() {
  const { run, scenario, t, epoch, bin, winLo, winHi } = useSim();
  const stageIdx = useApp((s) => s.narrativeStage);
  const source = useApp((s) => s.source);
  const destination = useApp((s) => s.destination);
  const a = actions();
  const stages = scenario.narrative;

  if (!stages) {
    return (
      <Panel id="view-02" view="02" title="Guided causal narrative">
        <Empty>This scenario has no 4-stage storyboard. Choose a “Surge → failure → recovery” scenario, or keep exploring with the playback controls.</Empty>
      </Panel>
    );
  }

  const bounds = stageBounds(scenario.events);
  const timeStage = bounds.reduce((acc, b, i) => (t >= b ? i : acc), 0);
  const active = stageIdx ?? timeStage;

  // Evidence at the current time.
  const route = routeFromTrees(epoch.trees, source, destination);
  const worst = run.queues
    .map((q) => ({ q, s: queueStats(run, q.idx, winLo, winHi) }))
    .filter((d) => d.s.rho !== null)
    .sort((x, y) => (y.s.rho ?? 0) - (x.s.rho ?? 0))[0];
  const fs = flowStats(run, -1, winLo, winHi);
  const lat = latencySamples(run, Math.max(0, (bin + 1) * run.binSec - WINDOW_SEC), (bin + 1) * run.binSec);

  return (
    <Panel id="view-02" view="02" title="Guided causal narrative" subtitle="Each stage loads an exact scenario time across all nine views." units={["t: s"]}>
      <ol className="stage-list">
        {stages.map((st, i) => (
          <li key={st.title}>
            <button className={`stage-btn ${i === active ? "stage-active" : ""}`} aria-current={i === active ? "step" : undefined} onClick={() => a.goToStage(i)}>
              <span className="stage-num">{i + 1}</span>
              <span className="min-w-0">
                <span className="block font-semibold">{st.title.replace(/^\d\.\s*/, "")}</span>
                <span className="block text-[11px] text-muted">loads t = {st.time} s</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="stage-caption" aria-live="polite">{stages[active].caption}</p>
      <dl className="evidence">
        <div><dt>Route {source}→{destination}</dt><dd>{route.reachable ? `${route.path!.join("-")} (cost ${formatCost(route.cost, route.cost % 1 ? 1 : 0)})` : "Unreachable · N/A"}</dd></div>
        <div><dt>Most loaded queue</dt><dd>{worst ? `${worst.q.key} · ρ ${fmtNA(worst.s.rho, 2)}${(worst.s.rho ?? 0) > 1 ? " ▲ overload" : ""}` : "N/A (no data yet)"}</dd></div>
        <div><dt>Loss, trailing {WINDOW_SEC} s</dt><dd>{fmtPct(lossRatio(fs.dropped, fs.generated), 1)} <span className="text-muted">({fs.dropped}/{fs.generated} pkts)</span></dd></div>
        <div><dt>P95 delay, trailing {WINDOW_SEC} s</dt><dd>{fmtNA(percentile(lat, 0.95), 1, " ms")}</dd></div>
      </dl>
      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <button className="btn" onClick={() => a.goToStage(Math.max(0, active - 1))} disabled={active === 0}><ChevronLeft size={15} />Prev</button>
        <span className="text-[11px] text-muted">Stage {active + 1} / {stages.length} · t = {t.toFixed(1)} s</span>
        <button className="btn" onClick={() => a.goToStage(Math.min(stages.length - 1, active + 1))} disabled={active === stages.length - 1}>Next<ChevronRight size={15} /></button>
      </div>
    </Panel>
  );
}
