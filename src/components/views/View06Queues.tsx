import { useMemo, useState } from "react";
import { queueStats } from "../../engine/simulator";
import { fmtPct, lossRatio } from "../../engine/queueing";
import { actions, useApp, useSim } from "../../state/hooks";
import { INK, STATUS } from "../../viz/palette";
import { Panel, fmtInt } from "../ui";

export function View06Queues() {
  const { run, epoch, bin, winLo, winHi } = useSim();
  const selectedEdge = useApp((s) => s.selectedEdge);
  const a = actions();
  const [scope, setScope] = useState<"cumulative" | "window">("cumulative");

  const rows = useMemo(() => {
    const lo = scope === "cumulative" ? 0 : winLo;
    return run.queues.map((q) => ({ q, s: queueStats(run, q.idx, lo, bin), now: queueStats(run, q.idx, winLo, winHi) }));
  }, [run, bin, winLo, winHi, scope]);

  const ranked = [...rows]
    .filter((r) => r.s.attempted > 0 || r.q.linkId === selectedEdge || r.now.inSystem > 0)
    .sort((x, y) => y.now.inSystem / y.q.K - x.now.inSystem / x.q.K || y.s.dropped - x.s.dropped || y.s.attempted - x.s.attempted);
  const bars = ranked.slice(0, 8);
  const selectedRows = rows.filter((r) => r.q.linkId === selectedEdge);
  const tableRows = [...selectedRows, ...ranked.filter((r) => r.q.linkId !== selectedEdge)].slice(0, 12);
  const tot = rows.reduce((acc, r) => ({ A: acc.A + r.s.attempted, Ad: acc.Ad + r.s.admitted, n: acc.n + r.s.inSystem, D: acc.D + r.s.dropped }), { A: 0, Ad: 0, n: 0, D: 0 });

  const BAR_X = 96;
  const BAR_W = 500;

  return (
    <Panel
      id="view-06"
      view="06"
      title="Queues & packet-loss monitor"
      subtitle={<>Occupancy n ∈ [0, K] per directed queue (packets in system, incl. the one in service) at t = {((bin + 1) * run.binSec).toFixed(1)} s, ranked by n/K</>}
      units={["n, K: packets", "loss: dropped/attempted"]}
    >
      {bin < 0 ? (
        <p className="empty-note">No completed 0.5 s interval yet. Step forward to see occupancy.</p>
      ) : (
        <svg viewBox={`0 0 700 ${bars.length * 26 + 22}`} className="w-full" role="img" aria-label="Ranked queue occupancy bars">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <g key={f}>
              <line x1={BAR_X + f * BAR_W} x2={BAR_X + f * BAR_W} y1={2} y2={bars.length * 26 + 4} stroke={f === 0 ? INK.axis : INK.grid} />
              <text x={BAR_X + f * BAR_W} y={bars.length * 26 + 18} textAnchor="middle" className="svg-tick">{f === 0 ? "0" : f === 1 ? "K" : `${f * 100}% K`}</text>
            </g>
          ))}
          {bars.map((r, i) => {
            const frac = r.now.inSystem / r.q.K;
            const y = 6 + i * 26;
            const up = epoch.linkUp[r.q.linkId];
            const hl = r.q.linkId === selectedEdge;
            return (
              <g key={r.q.key} className="cursor-pointer" onClick={() => a.selectEdge(hl ? null : r.q.linkId)}>
                <title>{`${r.q.key}: n = ${r.now.inSystem} of K = ${r.q.K}${up ? "" : " (link down)"}`}</title>
                <text x={BAR_X - 6} y={y + 12} textAnchor="end" className={hl ? "svg-label-strong" : "svg-label"}>{r.q.key.replace(">", "→")}</text>
                <rect x={BAR_X} y={y} width={BAR_W} height={16} rx={4} fill="#1a252e" stroke={hl ? "#fff" : "none"} />
                <rect x={BAR_X} y={y} width={Math.max(0, frac * BAR_W)} height={16} rx={4} fill={frac >= 1 ? STATUS.critical : frac > 0.6 ? STATUS.warning : "#8fb4cf"} />
                <text x={BAR_X + BAR_W + 6} y={y + 12} className="svg-value">{up ? `${r.now.inSystem}/${r.q.K}${frac >= 1 ? " full" : ""}` : "down"}</text>
              </g>
            );
          })}
        </svg>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        <p className="table-note m-0">Counts {scope === "cumulative" ? "from 0 s" : "over the trailing 2 s"} to t. Loss = Σ dropped / Σ attempted (blocked at full buffer + flushed on link failure).</p>
        <div className="seg" role="radiogroup" aria-label="Counting window">
          <button role="radio" aria-checked={scope === "cumulative"} className={scope === "cumulative" ? "seg-on" : ""} onClick={() => setScope("cumulative")}>Since 0 s</button>
          <button role="radio" aria-checked={scope === "window"} className={scope === "window" ? "seg-on" : ""} onClick={() => setScope("window")}>Last 2 s</button>
        </div>
      </div>
      <div className="table-wrap max-h-[300px]">
        <table className="data-table">
          <thead>
            <tr><th scope="col">Queue</th><th scope="col" className="num">Attempted</th><th scope="col" className="num">Admitted</th><th scope="col" className="num">In system</th><th scope="col" className="num">Dropped</th><th scope="col" className="num">Loss fraction</th></tr>
          </thead>
          <tbody>
            {tableRows.map((r) => {
              const lr = lossRatio(r.s.dropped, r.s.attempted);
              return (
                <tr key={r.q.key} className={r.q.linkId === selectedEdge ? "row-hl" : ""}>
                  <td className="font-mono">{r.q.key.replace(">", "→")}</td>
                  <td className="num">{fmtInt(r.s.attempted)}</td>
                  <td className="num">{fmtInt(r.s.admitted)}</td>
                  <td className="num">{r.s.inSystem}</td>
                  <td className="num">{fmtInt(r.s.dropped)}{r.s.flushed > 0 && <span className="text-muted" title="flushed on link failure"> ({r.s.flushed} fl.)</span>}</td>
                  <td className="num">{fmtPct(lr, 2)} <span className="text-muted">{r.s.attempted > 0 ? `(${fmtInt(r.s.dropped)}/${fmtInt(r.s.attempted)})` : "(0/0)"}</span></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All queues</th>
              <td className="num">{fmtInt(tot.A)}</td>
              <td className="num">{fmtInt(tot.Ad)}</td>
              <td className="num">{tot.n}</td>
              <td className="num">{fmtInt(tot.D)}</td>
              <td className="num">{fmtPct(lossRatio(tot.D, tot.A), 2)} <span className="text-muted">({fmtInt(tot.D)}/{fmtInt(tot.A)})</span></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Panel>
  );
}
