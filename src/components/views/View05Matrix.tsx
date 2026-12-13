import { useMemo } from "react";
import { queueStats } from "../../engine/simulator";
import { actions, useApp, useSim } from "../../state/hooks";
import { INK, rhoColor, rhoInk, STATUS } from "../../viz/palette";
import { Panel } from "../ui";

export function View05Matrix() {
  const { run, topology, epoch, winLo, winHi, bin } = useSim();
  const selectedEdge = useApp((s) => s.selectedEdge);
  const a = actions();
  const ids = topology.nodes.map((n) => n.id);
  const N = ids.length;

  const rho = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const q of run.queues) m.set(q.key, bin >= 0 ? queueStats(run, q.idx, winLo, winHi).rho : null);
    return m;
  }, [run, winLo, winHi, bin]);

  const cell = Math.max(22, Math.min(54, Math.floor(560 / N)));
  const pad = 46;
  const size = pad + N * cell;
  const showText = cell >= 34;
  let overloaded = 0;
  for (const v of rho.values()) if (v !== null && v > 1) overloaded++;

  return (
    <Panel
      id="view-05"
      view="05"
      title="Global congestion matrix"
      subtitle={<>Offered utilization ρ = λ/μ of each directed queue (row = sending router, column = receiving router), trailing 2 s. {bin < 0 ? "No completed interval yet." : `${overloaded} queue${overloaded === 1 ? "" : "s"} overloaded (ρ > 1).`}</>}
      units={["ρ: unitless (0 → 1+)"]}
    >
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${size + 4} ${size + 4}`} className="mx-auto w-full" style={{ maxWidth: Math.max(360, size + 4) }} role="group" aria-label="Utilization matrix; activate a cell to select its link">
          <defs>
            <pattern id="hatch-cell" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill={STATUS.critical} />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#7a1010" strokeWidth="2.5" />
            </pattern>
            <pattern id="hatch-down" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(135)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="#59697480" strokeWidth="2" />
            </pattern>
          </defs>
          {ids.map((id, i) => (
            <g key={id}>
              <text x={pad - 6} y={pad + i * cell + cell / 2 + 4} textAnchor="end" className="svg-tick">{id}</text>
              <text x={pad + i * cell + cell / 2} y={pad - 8} textAnchor="middle" className="svg-tick" transform={N > 8 ? `rotate(-50 ${pad + i * cell + cell / 2} ${pad - 8})` : undefined}>{id}</text>
            </g>
          ))}
          {ids.map((from, i) =>
            ids.map((to, j) => {
              const x = pad + j * cell;
              const y = pad + i * cell;
              const key = `${from}>${to}`;
              const qi = run.queueIndex[key];
              if (qi === undefined) {
                return (
                  <g key={key} aria-hidden="true">
                    <rect x={x + 1} y={y + 1} width={cell - 2} height={cell - 2} rx={3} fill="none" stroke="#1f2b34" />
                    {showText && i !== j && <text x={x + cell / 2} y={y + cell / 2 + 3} textAnchor="middle" className="svg-none">none</text>}
                  </g>
                );
              }
              const q = run.queues[qi];
              const up = epoch.linkUp[q.linkId];
              const v = rho.get(key) ?? null;
              const selected = selectedEdge === q.linkId;
              const label = `${from} to ${to}: ${!up ? "link down" : v === null ? "no data" : `ρ ${v.toFixed(2)}${v > 1 ? " overload" : ""}`}`;
              return (
                <g key={key} role="button" tabIndex={0} aria-label={label} aria-pressed={selected} className="cursor-pointer"
                  onClick={() => a.selectEdge(selected ? null : q.linkId)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); a.selectEdge(selected ? null : q.linkId); } }}>
                  <title>{label}</title>
                  <rect x={x + 1} y={y + 1} width={cell - 2} height={cell - 2} rx={3}
                    fill={!up ? "url(#hatch-down)" : v !== null && v > 1 ? "url(#hatch-cell)" : v === null ? "#1c2730" : rhoColor(v)}
                    stroke={selected ? "#ffffff" : !up ? STATUS.critical : "none"} strokeWidth={selected ? 2.5 : 1} strokeDasharray={!up && !selected ? "3 2" : undefined} />
                  {showText && (
                    <text x={x + cell / 2} y={y + cell / 2 + 4} textAnchor="middle" className="svg-cell" fill={!up ? STATUS.critical : v === null ? INK.secondary : rhoInk(v)}>
                      {!up ? (cell >= 44 ? "× down" : "×") : v === null ? "–" : v > 1 ? `▲${v.toFixed(2)}` : v.toFixed(2)}
                    </text>
                  )}
                  {!showText && v !== null && v > 1 && up && <text x={x + cell / 2} y={y + cell / 2 + 4} textAnchor="middle" className="svg-cell" fill="#fff">▲</text>}
                </g>
              );
            }),
          )}
        </svg>
      </div>
      <div className="legend">
        <span><svg width="80" height="10" aria-hidden="true"><defs><linearGradient id="lg-m"><stop offset="0" stopColor={rhoColor(0)} /><stop offset="0.5" stopColor={rhoColor(0.5)} /><stop offset="1" stopColor={rhoColor(1)} /></linearGradient></defs><rect width="80" height="10" rx="2" fill="url(#lg-m)" /></svg> 0 → 1.0</span>
        <span><svg width="16" height="12" aria-hidden="true"><rect width="16" height="12" rx="2" fill="url(#hatch-cell)" /></svg> ▲ ρ &gt; 1 overload (value shown, never clipped)</span>
        <span><svg width="16" height="12" aria-hidden="true"><rect x="0.5" y="0.5" width="15" height="11" rx="2" fill="url(#hatch-down)" stroke={STATUS.critical} strokeDasharray="3 2" /></svg> × link down</span>
        <span><svg width="16" height="12" aria-hidden="true"><rect x="0.5" y="0.5" width="15" height="11" rx="2" fill="none" stroke="#2c3a45" /></svg> none = no link (not 0)</span>
        <span><svg width="16" height="12" aria-hidden="true"><rect width="16" height="12" rx="2" fill="#1c2730" /></svg> – no data yet</span>
        {!showText && <span className="text-muted">Hover or focus a cell for its exact ρ.</span>}
      </div>
    </Panel>
  );
}
