import { useMemo } from "react";
import { queueStats } from "../../engine/simulator";
import { routeFromTrees, formatCost } from "../../engine/routing";
import { fmtNA } from "../../engine/queueing";
import { actions, useApp, useSim } from "../../state/hooks";
import { INK, rhoColor, SERIES, STATUS } from "../../viz/palette";
import { Panel } from "../ui";

const W = 1000;
const H = 560;
const px = (x: number) => 40 + (x / 100) * (W - 80);
const py = (y: number) => 34 + (y / 100) * (H - 76);

export function View01Topology() {
  const { run, topology, epoch, winLo, winHi, bin } = useSim();
  const source = useApp((s) => s.source);
  const destination = useApp((s) => s.destination);
  const selectedRouter = useApp((s) => s.selectedRouter);
  const selectedEdge = useApp((s) => s.selectedEdge);
  const reducedMotion = useApp((s) => s.reducedMotion);
  const a = actions();

  const pos = useMemo(() => new Map(topology.nodes.map((n) => [n.id, { x: px(n.x), y: py(n.y) }])), [topology]);
  const route = routeFromTrees(epoch.trees, source, destination);
  const routeLinks = new Set(route.links);

  const dirStats = useMemo(
    () => run.queues.map((q) => ({ q, s: queueStats(run, q.idx, winLo, winHi) })),
    [run, winLo, winHi],
  );
  const byKey = new Map(dirStats.map((d) => [d.q.key, d]));
  const hasData = bin >= 0;

  const sel = topology.links.find((l) => l.id === selectedEdge);
  const selNode = topology.nodes.find((n) => n.id === selectedRouter);

  return (
    <Panel
      id="view-01"
      view="01"
      title="Topology & animated packet flow"
      subtitle={<>Line width ∝ bandwidth · color = offered utilization ρ (trailing 2 s) · bars = queue occupancy n/K · particles ∝ delivered rate, speed ∝ simulated residence + propagation time</>}
      units={["cost: unitless", "b: Mbps", "ρ: λ/μ"]}
    >
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="group" aria-label={`Network topology ${topology.name}. Route ${source} to ${destination}: ${route.reachable ? route.path!.join(" → ") : "Unreachable"}`}>
          <defs>
            <pattern id="hatch-red" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill={STATUS.critical} />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#7a1010" strokeWidth="3" />
            </pattern>
            <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill={INK.primary} />
            </marker>
          </defs>

          {/* Links */}
          {topology.links.map((l) => {
            const p = pos.get(l.source)!;
            const q = pos.get(l.target)!;
            const up = epoch.linkUp[l.id];
            const ab = byKey.get(`${l.source}>${l.target}`)!;
            const ba = byKey.get(`${l.target}>${l.source}`)!;
            const rho = hasData ? Math.max(ab.s.rho ?? 0, ba.s.rho ?? 0) : null;
            const width = 2 + 2.2 * Math.log2(1 + l.bandwidthMbps / 6);
            const mx = (p.x + q.x) / 2;
            const my = (p.y + q.y) / 2;
            const onRoute = routeLinks.has(l.id);
            const selected = selectedEdge === l.id;
            const color = !up ? INK.idle : rho === null || rho === 0 ? INK.idle : rhoColor(rho > 1 ? rho : 0.2 + 0.8 * rho); // lift the low end off the dark canvas
            const label = `Link ${l.id}: cost ${epoch.weights[l.id].toFixed(epoch.weights[l.id] % 1 ? 1 : 0)}, ${l.bandwidthMbps.toFixed(l.bandwidthMbps % 1 ? 2 : 0)} Mbps, ${up ? `utilization ρ ${fmtNA(rho, 2)}` : "DOWN"}`;
            return (
              <g key={l.id} className="link-g" role="button" tabIndex={0} aria-label={label} aria-pressed={selected}
                onClick={() => a.selectEdge(selected ? null : l.id)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); a.selectEdge(selected ? null : l.id); } }}>
                <title>{label}</title>
                {onRoute && up && <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={INK.primary} strokeOpacity={0.22} strokeWidth={width + 10} strokeLinecap="round" />}
                {selected && <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#ffffff" strokeWidth={width + 5} strokeLinecap="round" />}
                <line x1={p.x} y1={p.y} x2={q.x} y2={q.y}
                  stroke={rho !== null && rho > 1 && up ? "url(#hatch-red)" : color}
                  strokeWidth={width} strokeLinecap="round"
                  strokeDasharray={up ? undefined : "8 7"} opacity={up ? 1 : 0.85} />
                <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="transparent" strokeWidth={22} />
                {!up && (
                  <g aria-hidden="true">
                    <circle cx={mx} cy={my} r={11} fill={INK.surface} stroke={STATUS.critical} strokeWidth={2} />
                    <path d={`M${mx - 5} ${my - 5} L${mx + 5} ${my + 5} M${mx + 5} ${my - 5} L${mx - 5} ${my + 5}`} stroke={STATUS.critical} strokeWidth={2.4} />
                  </g>
                )}
                <g aria-hidden="true" transform={`translate(${mx}, ${my + (up ? -14 : -22)})`}>
                  <rect x={-17} y={-10} width={34} height={17} rx={4} fill="#0b1117" fillOpacity={0.85} />
                  <text textAnchor="middle" y={3} className="svg-cost">{formatCost(epoch.weights[l.id], epoch.weights[l.id] % 1 ? 1 : 0)}</text>
                </g>
                {up && rho !== null && rho > 1 && (
                  <text aria-hidden="true" x={mx} y={my + 22} textAnchor="middle" className="svg-overload">▲ ρ {rho.toFixed(2)}</text>
                )}
                {/* Queue occupancy gauges, one per direction (drawn near the sending end) */}
                {up && [ab, ba].map((d) => {
                  const from = pos.get(d.q.from)!;
                  const to = pos.get(d.q.to)!;
                  const dx = to.x - from.x;
                  const dy = to.y - from.y;
                  const len = Math.hypot(dx, dy) || 1;
                  const ux = dx / len;
                  const uy = dy / len;
                  const nx = -uy * (width / 2 + 6);
                  const ny = ux * (width / 2 + 6);
                  const L = Math.min(34, len * 0.28);
                  const sx = from.x + ux * 26 + nx;
                  const sy = from.y + uy * 26 + ny;
                  const frac = hasData ? d.s.inSystem / d.q.K : 0;
                  return (
                    <g key={d.q.key} aria-hidden="true">
                      <line x1={sx} y1={sy} x2={sx + ux * L} y2={sy + uy * L} stroke="#22313c" strokeWidth={4} strokeLinecap="round" />
                      {frac > 0 && <line x1={sx} y1={sy} x2={sx + ux * L * frac} y2={sy + uy * L * frac} stroke={frac >= 1 ? STATUS.critical : frac > 0.6 ? STATUS.warning : "#cfd9e0"} strokeWidth={4} strokeLinecap="round" />}
                    </g>
                  );
                })}
                {/* Packet particles or static directed arrows */}
                {up && hasData && [ab, ba].map((d) => {
                  if (d.s.servedPps <= 0) return null;
                  const from = pos.get(d.q.from)!;
                  const to = pos.get(d.q.to)!;
                  const offX = -(to.y - from.y) / (Math.hypot(to.x - from.x, to.y - from.y) || 1) * 3;
                  const offY = (to.x - from.x) / (Math.hypot(to.x - from.x, to.y - from.y) || 1) * 3;
                  if (reducedMotion) {
                    const ax = from.x + (to.x - from.x) * 0.62 + offX * 3;
                    const ay = from.y + (to.y - from.y) * 0.62 + offY * 3;
                    const bx = from.x + (to.x - from.x) * 0.7 + offX * 3;
                    const by = from.y + (to.y - from.y) * 0.7 + offY * 3;
                    return (
                      <g key={`a-${d.q.key}`} aria-hidden="true">
                        <line x1={ax} y1={ay} x2={bx} y2={by} stroke={INK.primary} strokeWidth={1.6} markerEnd="url(#arrow)" />
                        <text x={bx + offX * 4} y={by + offY * 4 + 3} className="svg-step" textAnchor="middle">{Math.round(d.s.servedPps)}/s</text>
                      </g>
                    );
                  }
                  const count = Math.max(1, Math.min(10, Math.round(d.s.servedPps / 120)));
                  const transitMs = (d.s.meanResidenceMs ?? 0) + d.q.propMs;
                  const dur = Math.min(6, 0.7 + transitMs * 0.045);
                  const path = `M${from.x + offX} ${from.y + offY} L${to.x + offX} ${to.y + offY}`;
                  return (
                    <g key={`p-${d.q.key}`} aria-hidden="true">
                      {Array.from({ length: count }, (_, i) => (
                        <circle key={i} r={3} fill={routeLinks.has(l.id) ? SERIES[0] : "#cfd9e0"} stroke="#0b1117" strokeWidth={1}>
                          <animateMotion dur={`${dur}s`} repeatCount="indefinite" begin={`${(-i * dur) / count}s`} path={path} />
                        </circle>
                      ))}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Routers */}
          {topology.nodes.map((n) => {
            const p = pos.get(n.id)!;
            const selected = selectedRouter === n.id;
            const role = n.id === source ? "S" : n.id === destination ? "D" : null;
            const isolated = (epoch.graph.adj.get(n.id) ?? []).length === 0;
            const r = n.label.length > 3 ? 17 : 15;
            return (
              <g key={n.id} className="node-g" role="button" tabIndex={0} aria-pressed={selected}
                aria-label={`Router ${n.label}${role === "S" ? ", source" : role === "D" ? ", destination" : ""}${isolated ? ", isolated" : ""}`}
                onClick={() => a.selectRouter(selected ? null : n.id)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); a.selectRouter(selected ? null : n.id); } }}>
                {selected && <circle cx={p.x} cy={p.y} r={r + 7} fill="none" stroke="#ffffff" strokeWidth={2} />}
                {role === "S" ? (
                  <rect x={p.x - r} y={p.y - r} width={2 * r} height={2 * r} rx={5} fill="#0f1922" stroke={SERIES[0]} strokeWidth={2.5} />
                ) : role === "D" ? (
                  <path d={`M${p.x} ${p.y - r - 3} L${p.x + r + 3} ${p.y} L${p.x} ${p.y + r + 3} L${p.x - r - 3} ${p.y} Z`} fill="#0f1922" stroke={SERIES[0]} strokeWidth={2.5} />
                ) : (
                  <circle cx={p.x} cy={p.y} r={r} fill="#0f1922" stroke={isolated ? STATUS.critical : "#8fa3b1"} strokeWidth={isolated ? 2.5 : 1.6} strokeDasharray={isolated ? "4 3" : undefined} />
                )}
                <text x={p.x} y={p.y + 4} textAnchor="middle" className="svg-node">{n.id}</text>
                {n.label !== n.id && <text x={p.x} y={p.y + r + 15} textAnchor="middle" className="svg-node-sub">{n.label}</text>}
                {role && <text x={p.x + r + 4} y={p.y - r - 2} className="svg-role">{role === "S" ? "source" : "dest."}</text>}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="info-strip" aria-live="polite">
        <div>
          <span className="lbl">Route {source} → {destination}</span>
          {route.reachable ? (
            <span className="val">{route.path!.join(" → ")} · cost <b>{formatCost(route.cost, route.cost % 1 ? 1 : 0)}</b> · {route.hops} hops</span>
          ) : (
            <span className="val text-crit"><b>Unreachable</b> · cost N/A · delay N/A</span>
          )}
        </div>
        {sel && (() => {
          const ab = byKey.get(`${sel.source}>${sel.target}`)!.s;
          const ba = byKey.get(`${sel.target}>${sel.source}`)!.s;
          return (
            <div>
              <span className="lbl">Link {sel.id}{sel.sourceTag === "topology-zoo" ? " (Topology Zoo)" : " (synthetic)"}</span>
              <span className="val">
                {epoch.linkUp[sel.id] ? "up" : <b className="text-crit">DOWN</b>} · c = {epoch.weights[sel.id].toFixed(1)} · b = {sel.bandwidthMbps.toFixed(2)} Mbps · K = {sel.bufferCapacity} ·
                ρ {sel.source}→{sel.target} {fmtNA(ab.rho, 2)}, {sel.target}→{sel.source} {fmtNA(ba.rho, 2)} ·
                n = {ab.inSystem}/{ba.inSystem}
              </span>
            </div>
          );
        })()}
        {selNode && !sel && (
          <div>
            <span className="lbl">Router {selNode.label}</span>
            <span className="val">location: {selNode.locationStatus} (layout only) · degree {(epoch.graph.adj.get(selNode.id) ?? []).length} · next hop → {destination}: {epoch.trees[destination]?.parent[selNode.id] ?? (selNode.id === destination ? "—(destination)" : "Unreachable")}</span>
          </div>
        )}
      </div>

      <div className="legend" aria-label="Legend">
        <span><svg width="44" height="8" aria-hidden="true"><defs><linearGradient id="lg-rho"><stop offset="0" stopColor={rhoColor(0.2)} /><stop offset="1" stopColor={rhoColor(1)} /></linearGradient></defs><rect width="44" height="8" rx="2" fill="url(#lg-rho)" /></svg> ρ 0 → 1</span>
        <span><svg width="20" height="8" aria-hidden="true"><rect width="20" height="8" rx="2" fill="url(#hatch-red)" /></svg> ρ &gt; 1 overload ▲</span>
        <span><svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke={INK.idle} strokeWidth="3" strokeDasharray="5 4" /></svg> link down ×</span>
        <span><svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke={INK.idle} strokeWidth="3" /></svg> idle / no data</span>
        <span><svg width="14" height="14" aria-hidden="true"><rect x="1" y="1" width="12" height="12" rx="3" fill="none" stroke={SERIES[0]} strokeWidth="2" /></svg> source</span>
        <span><svg width="14" height="14" aria-hidden="true"><path d="M7 0 L14 7 L7 14 L0 7Z" fill="none" stroke={SERIES[0]} strokeWidth="2" /></svg> destination</span>
        <span><svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke={INK.primary} strokeOpacity=".35" strokeWidth="8" /></svg> active route</span>
        <span>{reducedMotion ? "→ 412/s = static arrow + served pkt/s (reduced motion)" : "● particles: count ∝ served pkt/s"}</span>
        <span className="text-muted">Positions are layout only; delay never uses screen distance.</span>
      </div>
    </Panel>
  );
}
