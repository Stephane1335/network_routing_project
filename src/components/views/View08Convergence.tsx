import { useMemo } from "react";
import { modeledConvergence } from "../../engine/convergence";
import { buildGraph, dijkstra, type RoutingGraph, type ShortestPathTree } from "../../engine/routing";
import type { RoutingEpoch } from "../../engine/simulator";
import { useApp, useSim } from "../../state/hooks";
import type { Topology } from "../../types/model";
import { SERIES, STATUS } from "../../viz/palette";
import { Empty, Panel } from "../ui";

const MAX_COLS = 32;

function graphOf(topology: Topology, linkUp: Record<string, boolean>, weights: Record<string, number>): RoutingGraph {
  const links = topology.links.map((l) => ({ ...l, status: linkUp[l.id] ? ("up" as const) : ("down" as const) }));
  return buildGraph(topology.nodes.map((n) => n.id), links, weights);
}

function MiniTree(props: { topology: Topology; linkUp: Record<string, boolean>; tree: ShortestPathTree; changed: Set<string>; title: string; dest: string }) {
  const { topology, linkUp, tree, changed, dest } = props;
  const W = 620;
  const H = 330;
  const pos = new Map(topology.nodes.map((n) => [n.id, { x: 22 + (n.x / 100) * (W - 44), y: 18 + (n.y / 100) * (H - 40) }]));
  const treeLinks = new Set(Object.values(tree.parentLink).filter(Boolean) as string[]);
  const markerId = `arr-${props.title.replace(/\W/g, "")}`;
  return (
    <figure className="m-0 min-w-0">
      <figcaption className="chart-cap">{props.title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-md bg-[#0e171f]" role="img" aria-label={`${props.title}: shortest-path tree toward ${dest}`}>
        <defs>
          <marker id={markerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L10 5 L0 10z" fill={SERIES[0]} /></marker>
        </defs>
        {topology.links.map((l) => {
          const a = pos.get(l.source)!;
          const b = pos.get(l.target)!;
          const up = linkUp[l.id];
          const inTree = treeLinks.has(l.id);
          let x1 = a.x, y1 = a.y, x2 = b.x, y2 = b.y;
          if (inTree) {
            // Orient child → parent (toward the destination).
            const child = tree.parent[l.source] !== null && tree.parentLink[l.source] === l.id ? l.source : l.target;
            const c = pos.get(child)!;
            const p = pos.get(tree.parent[child]!)!;
            const len = Math.hypot(p.x - c.x, p.y - c.y) || 1;
            x1 = c.x; y1 = c.y; x2 = p.x - ((p.x - c.x) / len) * 13; y2 = p.y - ((p.y - c.y) / len) * 13;
          }
          return (
            <g key={l.id}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={!up ? STATUS.critical : inTree ? SERIES[0] : "#33444f"} strokeWidth={inTree ? 3 : 1.4} strokeDasharray={up ? undefined : "6 5"} markerEnd={inTree ? `url(#${markerId})` : undefined} />
              {!up && <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 + 4} textAnchor="middle" className="svg-cut">×</text>}
            </g>
          );
        })}
        {topology.nodes.map((n) => {
          const p = pos.get(n.id)!;
          const ch = changed.has(n.id);
          const unreachable = n.id !== dest && tree.parent[n.id] === null;
          return (
            <g key={n.id}>
              {ch && <rect x={p.x - 13} y={p.y - 13} width={26} height={26} rx={4} fill="none" stroke={STATUS.warning} strokeWidth={2} transform={`rotate(45 ${p.x} ${p.y})`} />}
              <circle cx={p.x} cy={p.y} r={10} fill="#0f1922" stroke={n.id === dest ? SERIES[0] : unreachable ? STATUS.critical : "#8fa3b1"} strokeWidth={n.id === dest ? 2.5 : 1.4} strokeDasharray={unreachable ? "3 2" : undefined} />
              <text x={p.x} y={p.y + 3.5} textAnchor="middle" className="svg-mini">{n.id}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function View08Convergence() {
  const { run, topology, t, epoch } = useSim();
  const algorithm = useApp((s) => s.algorithm);
  const destination = useApp((s) => s.destination);
  const frozen = useApp((s) => s.frozenBeforeSnapshot);

  const pair = useMemo(() => {
    if (frozen && frozen.topologyId === topology.id) {
      const changedLinks = topology.links.filter((l) => frozen.linkUp[l.id] !== epoch.linkUp[l.id] || frozen.weights[l.id] !== epoch.weights[l.id]).map((l) => l.id);
      return { before: { linkUp: frozen.linkUp, weights: frozen.weights, label: `Before (frozen ${frozen.label})` }, after: { linkUp: epoch.linkUp, weights: epoch.weights, label: `After (now, t = ${t.toFixed(1)} s)` }, changedLinks, note: "frozen" as const };
    }
    const changes = run.epochs.filter((e, i) => i > 0 && !e.cause.startsWith("adaptive"));
    if (!changes.length) return null;
    const past = changes.filter((e) => e.time <= t + 1e-9);
    const chg: RoutingEpoch = past.length ? past[past.length - 1] : changes[0];
    const prev = run.epochs[run.epochs.indexOf(chg) - 1];
    return {
      before: { linkUp: prev.linkUp, weights: prev.weights, label: `Before (t < ${chg.time} s)` },
      after: { linkUp: chg.linkUp, weights: chg.weights, label: `After ${chg.cause} (t = ${chg.time} s)` },
      changedLinks: chg.changedLinks,
      note: past.length ? ("past" as const) : ("upcoming" as const),
    };
  }, [frozen, topology, epoch, run, t]);

  const model = useMemo(() => {
    if (!pair) return null;
    const gB = graphOf(topology, pair.before.linkUp, pair.before.weights);
    const gA = graphOf(topology, pair.after.linkUp, pair.after.weights);
    const tB = dijkstra(gB, destination).tree;
    const tA = dijkstra(gA, destination).tree;
    const changed = new Set(gA.nodes.filter((v) => tB.parent[v] !== tA.parent[v]));
    const endpoints = pair.changedLinks.flatMap((id) => {
      const l = topology.links.find((x) => x.id === id)!;
      return [l.source, l.target];
    });
    const trace = modeledConvergence(algorithm, gB, gA, endpoints, destination);
    return { tB, tA, changed, trace };
  }, [pair, topology, destination, algorithm]);

  if (!pair || !model) {
    return (
      <Panel id="view-08" view="08" title="Failure & modeled convergence">
        <Empty>This scenario has no topology change. Press <b>Freeze before</b>, then change the time or cost sliders to compare two routing states.</Empty>
      </Panel>
    );
  }

  const { trace } = model;
  const cols = trace.perRound.slice(0, MAX_COLS + 1);
  const routers = topology.nodes.map((n) => n.id);

  return (
    <Panel
      id="view-08"
      view="08"
      title="Failure & modeled convergence"
      subtitle={<>Shortest-path trees toward <b>{destination}</b> before vs after {pair.changedLinks.length ? pair.changedLinks.join(", ") : "the frozen state"}{pair.note === "upcoming" && " (upcoming: step past the event to apply it)"}. Convergence is measured in modeled synchronous rounds and messages only. No protocol milliseconds are implied.</>}
      units={["rounds", "messages"]}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <MiniTree topology={topology} linkUp={pair.before.linkUp} tree={model.tB} changed={new Set()} title={pair.before.label} dest={destination} />
        <MiniTree topology={topology} linkUp={pair.after.linkUp} tree={model.tA} changed={model.changed} title={pair.after.label} dest={destination} />
      </div>
      <div className="legend">
        <span><svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke={SERIES[0]} strokeWidth="3" /></svg> tree edge (→ toward {destination})</span>
        <span><svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke={STATUS.critical} strokeWidth="2" strokeDasharray="5 4" /></svg> × failed link</span>
        <span><svg width="14" height="14" aria-hidden="true"><rect x="3" y="3" width="8" height="8" fill="none" stroke={STATUS.warning} strokeWidth="2" transform="rotate(45 7 7)" /></svg> next hop changed ({model.changed.size})</span>
        <span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke={STATUS.critical} strokeDasharray="3 2" /></svg> unreachable</span>
      </div>

      <h3 className="sub-h">
        Swimlane: next hop toward {destination} by router and round · {trace.model === "link-state" ? "link-state LSA flooding" : "distance-vector exchange (stale start, no split horizon)"} ·{" "}
        <b>{trace.rounds}</b> rounds · <b>{trace.messages}</b> messages
        {trace.countToInfinity && <span className="text-warn"> · ⚠ count-to-infinity (∞ capped at Σc + 1)</span>}
      </h3>
      <div className="table-wrap">
        <table className="data-table swimlane">
          <thead>
            <tr>
              <th scope="col">Router</th>
              {cols.map((r) => <th key={r.round} scope="col" className="num">R{r.round}</th>)}
              {trace.perRound.length > cols.length && <th scope="col">…</th>}
            </tr>
          </thead>
          <tbody>
            {routers.map((v) => (
              <tr key={v}>
                <th scope="row">{v}</th>
                {cols.map((r, i) => {
                  const nh = r.nextHop[v] ?? null;
                  const prev = i > 0 ? cols[i - 1].nextHop[v] ?? null : nh;
                  const changedHere = i > 0 && prev !== nh;
                  return (
                    <td key={r.round} className={`num ${changedHere ? "cell-improved" : ""} ${r.senders.includes(v) ? "cell-sender" : ""}`} title={r.senders.includes(v) ? "sent messages this round" : undefined}>
                      {v === destination ? "·" : nh === null ? <span className="text-crit">—</span> : <>{changedHere && "Δ "}{nh}</>}
                    </td>
                  );
                })}
                {trace.perRound.length > cols.length && <td>…</td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Msgs</th>
              {cols.map((r) => <td key={r.round} className="num">{r.messages}</td>)}
              {trace.perRound.length > cols.length && <td>…</td>}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="table-note">Δ = next hop changed this round · underlined = router sent messages this round · — = no route. {trace.perRound.length > cols.length && `Showing the first ${MAX_COLS} of ${trace.rounds} rounds.`} The data plane in the simulator installs converged tables at the event instant. This swimlane shows the modeled control-plane path there.</p>
    </Panel>
  );
}
