/**
 * Seeded discrete-event network simulator.
 *
 * Every direction of every undirected link is an independent FIFO M/M/1/K
 * queue. Arrivals come from Poisson flows plus forwarded packets. Service times
 * are exponential with μ_e = 10⁶·b_e / 12 000 packets/s. System capacity is K_e,
 * counting the packet in service. An arrival that finds n_e = K_e is blocked
 * (dropped) immediately; only admitted packets enter the queue.
 *
 * FIFO single-server departures are computed exactly with the Lindley
 * recursion, dep = max(arrival, previous dep) + S. That avoids separate
 * departure events and stays exact. Departures are counted as "served" when
 * time passes them (at the next arrival or at every bin boundary), so per-bin
 * conservation A = S + D + (n_end − n_start) holds exactly.
 *
 * Routing is hop-by-hop on destination-rooted shortest-path trees over
 * G_t = (V, E_t). The data plane installs converged tables at the instant of
 * each change. The control-plane cost of getting there is reported separately
 * in modeled rounds and messages (see convergence.ts).
 */
import type { Algorithm, Flow, Scenario, ScenarioEvent, Topology } from "../types/model";
import { EventHeap, type HeapItem } from "./heap";
import { deriveSeed, exponential, mulberry32, type Rng } from "./prng";
import { PACKET_BITS, percentileSorted, propagationMs, serviceRatePps } from "./queueing";
import { allDestinationTrees, buildGraph, type RoutingGraph, type ShortestPathTree } from "./routing";
import { floodLSA, modeledConvergence } from "./convergence";

export interface AdaptiveParams {
  /** Fixed decision interval (s). */
  intervalSec: number;
  /** Weight multiplier slope: w = c·(1 + β·occupancy/K). */
  beta: number;
  /** Hysteresis band: adopt a new weight only if |Δw| > h·c. */
  hysteresis: number;
}

export const DEFAULT_ADAPTIVE: AdaptiveParams = { intervalSec: 2, beta: 4, hysteresis: 0.5 };

export interface SimConfig {
  topology: Topology;
  scenario: Scenario;
  algorithm: Algorithm;
  seed: number;
  /** Replaces c_e at t = 0 (route-cost explorer sliders). */
  costOverrides?: Record<string, number>;
  binSec?: number;
  adaptive?: AdaptiveParams;
  maxHops?: number;
}

export interface DirectedQueue {
  idx: number;
  key: string; // "A>C"
  linkId: string;
  from: string;
  to: string;
  mu: number;
  K: number;
  propMs: number;
  propSynthetic: boolean;
}

export interface RoutingEpoch {
  time: number;
  cause: string;
  linkUp: Record<string, boolean>;
  baseCost: Record<string, number>;
  /** Effective routing weights (adaptive: base × congestion multiplier). */
  weights: Record<string, number>;
  graph: RoutingGraph;
  trees: Record<string, ShortestPathTree>;
  changedLinks: string[];
  /** Modeled control-plane cost of converging to this epoch. */
  control: { model: "link-state" | "distance-vector"; rounds: number; messages: number };
}

export interface TimelineMarker {
  time: number;
  type: ScenarioEvent["type"] | "adaptive";
  target: string;
  label: string;
}

export interface RunResult {
  key: string;
  topologyId: string;
  scenarioId: string;
  algorithm: Algorithm;
  seed: number;
  durationSec: number;
  binSec: number;
  nBins: number;
  queues: DirectedQueue[];
  queueIndex: Record<string, number>;
  /** Per (bin, queue) counters, index = bin * Q + q. */
  q: {
    attempted: Int32Array;
    admitted: Int32Array;
    blocked: Int32Array;
    flushed: Int32Array;
    served: Int32Array;
    nEnd: Int32Array;
    residenceSumMs: Float64Array;
    waitSumMs: Float64Array;
  };
  flows: Flow[];
  /** Per (bin, flow) counters, index = bin * F + f. */
  f: {
    generated: Int32Array;
    delivered: Int32Array;
    dropped: Int32Array;
    noRoute: Int32Array;
  };
  deliveries: { time: Float64Array; flow: Int32Array; latencyMs: Float64Array };
  series: {
    p50: (number | null)[];
    p95: (number | null)[];
    throughputMbps: number[];
    perFlowP50: (number | null)[][];
    perFlowP95: (number | null)[][];
    perFlowThroughputMbps: number[][];
  };
  epochs: RoutingEpoch[];
  markers: TimelineMarker[];
  totals: {
    generated: number;
    delivered: number;
    dropped: number;
    noRoute: number;
    ttl: number;
    inFlight: number;
    linkAttempted: number;
    linkBlocked: number;
    linkFlushed: number;
    controlMessages: number;
    controlRounds: number;
    p50Ms: number | null;
    p95Ms: number | null;
    throughputMbps: number;
  };
  /** max |A − S − D − (n_end − n_start)| over all bins and queues (must be 0). */
  conservationMaxError: number;
}

const enum Kind {
  Bin = 0,
  Topo = 1,
  Adapt = 2,
  Gen = 3,
  Arrive = 4,
}

interface Ev extends HeapItem {
  k: Kind;
  a: number;
  b: number;
}

export function runKey(c: Pick<SimConfig, "topology" | "scenario" | "algorithm" | "seed" | "costOverrides">): string {
  const ov = c.costOverrides ? Object.entries(c.costOverrides).sort().map(([k, v]) => `${k}=${v}`).join(",") : "";
  return `${c.topology.id}|${c.scenario.id}|${c.algorithm}|${c.seed}|${ov}`;
}

/** Piecewise-constant Poisson arrival times for one flow (surges change λ). */
export function flowArrivalTimes(flow: Flow, events: ScenarioEvent[], rng: Rng, horizonSec: number): number[] {
  const surges = events.filter((e) => e.type === "surge" && e.target === flow.id).sort((x, y) => x.time - y.time);
  const end = Math.min(flow.endSec, horizonSec);
  const out: number[] = [];
  let rate = flow.ratePps;
  for (const s of surges) if (s.time <= flow.startSec) rate = s.value ?? rate;
  const cuts = surges.filter((s) => s.time > flow.startSec && s.time < end);
  let segStart = flow.startSec;
  for (let i = 0; i <= cuts.length; i++) {
    const segEnd = i < cuts.length ? cuts[i].time : end;
    if (rate > 0) {
      let t = segStart;
      for (;;) {
        t += exponential(rng, rate);
        if (t >= segEnd) break; // memoryless: restart cleanly at the next segment
        out.push(t);
      }
    }
    if (i < cuts.length) rate = cuts[i].value ?? rate;
    segStart = segEnd;
  }
  return out;
}

export function simulate(cfg: SimConfig): RunResult {
  const { topology, scenario, algorithm, seed } = cfg;
  const binSec = cfg.binSec ?? 0.5;
  const adaptive = cfg.adaptive ?? DEFAULT_ADAPTIVE;
  const maxHops = cfg.maxHops ?? 64;
  const nBins = Math.max(1, Math.ceil(scenario.durationSec / binSec - 1e-9));
  const horizon = nBins * binSec;
  const nodeIds = topology.nodes.map((n) => n.id);

  /* ---------- directed queues ---------- */
  const queues: DirectedQueue[] = [];
  const queueIndex: Record<string, number> = {};
  for (const l of [...topology.links].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const prop = propagationMs(l.distanceKm, topology.syntheticPropagationMs);
    for (const [from, to] of [[l.source, l.target], [l.target, l.source]] as const) {
      const key = `${from}>${to}`;
      queueIndex[key] = queues.length;
      queues.push({ idx: queues.length, key, linkId: l.id, from, to, mu: serviceRatePps(l.bandwidthMbps), K: l.bufferCapacity, propMs: prop.ms, propSynthetic: prop.synthetic });
    }
  }
  const Q = queues.length;
  const F = scenario.flows.length;
  const q = {
    attempted: new Int32Array(nBins * Q),
    admitted: new Int32Array(nBins * Q),
    blocked: new Int32Array(nBins * Q),
    flushed: new Int32Array(nBins * Q),
    served: new Int32Array(nBins * Q),
    nEnd: new Int32Array(nBins * Q),
    residenceSumMs: new Float64Array(nBins * Q),
    waitSumMs: new Float64Array(nBins * Q),
  };
  const f = {
    generated: new Int32Array(nBins * F),
    delivered: new Int32Array(nBins * F),
    dropped: new Int32Array(nBins * F),
    noRoute: new Int32Array(nBins * F),
  };

  const deps: number[][] = queues.map(() => []);
  const pkts: number[][] = queues.map(() => []);
  const head = new Int32Array(Q);
  const lastDep = new Float64Array(Q);
  const svcRng: Rng[] = queues.map((qq) => mulberry32(deriveSeed(seed, `svc:${qq.key}`)));

  /* ---------- packets ---------- */
  const pFlow: number[] = [];
  const pBorn: number[] = [];
  const pHops: number[] = [];
  const pAlive: number[] = []; // 1 alive, 0 dead/delivered
  let ttlDrops = 0;

  const delT: number[] = [];
  const delF: number[] = [];
  const delL: number[] = [];

  /* ---------- routing state ---------- */
  const linkUp: Record<string, boolean> = {};
  const baseCost: Record<string, number> = {};
  const mult: Record<string, number> = {};
  for (const l of topology.links) {
    linkUp[l.id] = l.status === "up";
    baseCost[l.id] = cfg.costOverrides?.[l.id] ?? l.cost;
    mult[l.id] = 1;
  }
  const linkById = new Map(topology.links.map((l) => [l.id, l]));
  const currentLinks = () => topology.links.map((l) => ({ ...l, status: linkUp[l.id] ? ("up" as const) : ("down" as const) }));
  const currentWeights = () => Object.fromEntries(topology.links.map((l) => [l.id, baseCost[l.id] * mult[l.id]]));
  const treeAlgo = algorithm === "bellman-ford" ? "bellman-ford" : "dijkstra";
  const trackDest = scenario.defaultDestination;

  const epochs: RoutingEpoch[] = [];
  const markers: TimelineMarker[] = [];
  let trees: Record<string, ShortestPathTree> = {};

  const installEpoch = (time: number, cause: string, changedLinks: string[], controlFor: "change" | "adaptive" | "initial") => {
    const weights = currentWeights();
    const graph = buildGraph(nodeIds, currentLinks(), weights);
    trees = allDestinationTrees(graph, treeAlgo);
    const before = epochs.length ? epochs[epochs.length - 1].graph : null;
    const endpoints = changedLinks.flatMap((id) => {
      const l = linkById.get(id)!;
      return [l.source, l.target];
    });
    let control: RoutingEpoch["control"];
    if (controlFor === "adaptive") {
      const fl = floodLSA(graph, endpoints);
      control = { model: "link-state", rounds: fl.rounds, messages: fl.messages };
    } else {
      const tr = modeledConvergence(algorithm, controlFor === "initial" ? null : before, graph, endpoints, trackDest);
      control = { model: tr.model, rounds: tr.rounds, messages: tr.messages };
    }
    epochs.push({ time, cause, linkUp: { ...linkUp }, baseCost: { ...baseCost }, weights, graph, trees, changedLinks, control });
  };
  installEpoch(0, "initial convergence", [], "initial");

  /* ---------- event queue ---------- */
  const heap = new EventHeap<Ev>();
  let seq = 0;
  const push = (t: number, k: Kind, a = 0, b = 0) => heap.push({ t, p: k, s: seq++, k, a, b });

  for (let k = 0; k < nBins; k++) push((k + 1) * binSec, Kind.Bin, k);
  const topoEvents = scenario.events
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.type !== "surge")
    .sort((x, y) => x.e.time - y.e.time || x.i - y.i);
  for (const { e, i } of topoEvents) push(e.time, Kind.Topo, i);
  for (const e of scenario.events) {
    if (e.type === "surge") markers.push({ time: e.time, type: "surge", target: e.target, label: `${e.target} → ${e.value} pps` });
  }
  if (algorithm === "adaptive") {
    for (let t = adaptive.intervalSec; t < horizon - 1e-9; t += adaptive.intervalSec) push(t, Kind.Adapt);
  }

  const nodeIndex = new Map(nodeIds.map((id, i) => [id, i]));
  const arrivals = scenario.flows.map((fl) => flowArrivalTimes(fl, scenario.events, mulberry32(deriveSeed(seed, `flow:${fl.id}`)), horizon));
  const genPtr = new Int32Array(F);
  scenario.flows.forEach((_, fi) => {
    if (arrivals[fi].length) push(arrivals[fi][0], Kind.Gen, fi);
  });

  let curBin = 0;

  const popServed = (qi: number, t: number) => {
    const d = deps[qi];
    let h = head[qi];
    while (h < d.length && d[h] <= t) {
      q.served[curBin * Q + qi]++;
      h++;
    }
    if (h > 4096 && h * 2 > d.length) {
      deps[qi] = d.slice(h);
      pkts[qi] = pkts[qi].slice(h);
      h = 0;
    }
    head[qi] = h;
  };

  const dropPacket = (p: number) => {
    pAlive[p] = 0;
    f.dropped[curBin * F + pFlow[p]]++;
  };

  const flushQueue = (qi: number, t: number) => {
    popServed(qi, t);
    const d = deps[qi];
    for (let h = head[qi]; h < d.length; h++) {
      q.flushed[curBin * Q + qi]++;
      dropPacket(pkts[qi][h]);
    }
    deps[qi] = [];
    pkts[qi] = [];
    head[qi] = 0;
    lastDep[qi] = t;
  };

  const enqueue = (qi: number, p: number, t: number) => {
    popServed(qi, t);
    const idx = curBin * Q + qi;
    q.attempted[idx]++;
    const qq = queues[qi];
    const n = deps[qi].length - head[qi];
    if (n >= qq.K) {
      q.blocked[idx]++;
      dropPacket(p);
      return;
    }
    const start = Math.max(t, lastDep[qi]);
    const dep = start + exponential(svcRng[qi], qq.mu);
    lastDep[qi] = dep;
    q.admitted[idx]++;
    q.residenceSumMs[idx] += (dep - t) * 1000;
    q.waitSumMs[idx] += (start - t) * 1000;
    deps[qi].push(dep);
    pkts[qi].push(p);
    pHops[p]++;
    push(dep + qq.propMs / 1000, Kind.Arrive, p, nodeIndex.get(qq.to)!);
  };

  const atRouter = (p: number, node: string, t: number) => {
    if (!pAlive[p]) return; // flushed while queued upstream
    const fi = pFlow[p];
    const dest = scenario.flows[fi].destination;
    if (node === dest) {
      pAlive[p] = 0;
      f.delivered[curBin * F + fi]++;
      delT.push(t);
      delF.push(fi);
      delL.push((t - pBorn[p]) * 1000);
      return;
    }
    if (pHops[p] >= maxHops) {
      ttlDrops++;
      dropPacket(p);
      return;
    }
    const nh = trees[dest]?.parent[node] ?? null;
    if (nh === null) {
      f.noRoute[curBin * F + fi]++;
      dropPacket(p);
      return;
    }
    enqueue(queueIndex[`${node}>${nh}`], p, t);
  };

  /* ---------- main loop ---------- */
  for (;;) {
    const ev = heap.pop();
    if (!ev) break;
    if (ev.t > horizon || (ev.k !== Kind.Bin && ev.t >= horizon)) break;
    switch (ev.k) {
      case Kind.Bin: {
        const k = ev.a;
        for (let qi = 0; qi < Q; qi++) {
          popServed(qi, ev.t);
          q.nEnd[k * Q + qi] = deps[qi].length - head[qi];
        }
        curBin = Math.min(nBins - 1, k + 1);
        if (k === nBins - 1) curBin = nBins; // nothing may be recorded after the horizon
        break;
      }
      case Kind.Topo: {
        const e = scenario.events[ev.a];
        const l = linkById.get(e.target)!;
        if (e.type === "link_cut") {
          if (!linkUp[l.id]) break;
          linkUp[l.id] = false;
          flushQueue(queueIndex[`${l.source}>${l.target}`], ev.t);
          flushQueue(queueIndex[`${l.target}>${l.source}`], ev.t);
          markers.push({ time: ev.t, type: e.type, target: l.id, label: `${l.id} down` });
          installEpoch(ev.t, `link ${l.id} cut`, [l.id], "change");
        } else if (e.type === "link_recover") {
          if (linkUp[l.id]) break;
          linkUp[l.id] = true;
          lastDep[queueIndex[`${l.source}>${l.target}`]] = ev.t;
          lastDep[queueIndex[`${l.target}>${l.source}`]] = ev.t;
          markers.push({ time: ev.t, type: e.type, target: l.id, label: `${l.id} up` });
          installEpoch(ev.t, `link ${l.id} recovered`, [l.id], "change");
        } else if (e.type === "weight_change") {
          baseCost[l.id] = e.value ?? baseCost[l.id];
          markers.push({ time: ev.t, type: e.type, target: l.id, label: `${l.id} cost → ${e.value}` });
          installEpoch(ev.t, `link ${l.id} cost → ${e.value}`, [l.id], "change");
        }
        break;
      }
      case Kind.Adapt: {
        const m = Math.max(1, Math.round(adaptive.intervalSec / binSec));
        const lastBin = Math.round(ev.t / binSec) - 1;
        const changed: string[] = [];
        for (const l of topology.links) {
          if (!linkUp[l.id]) continue;
          let occ = 0;
          for (const key of [`${l.source}>${l.target}`, `${l.target}>${l.source}`]) {
            const qi = queueIndex[key];
            let s = 0;
            let c = 0;
            for (let b = Math.max(0, lastBin - m + 1); b <= lastBin; b++) {
              s += q.nEnd[b * Q + qi];
              c++;
            }
            occ = Math.max(occ, c ? s / c / queues[qi].K : 0);
          }
          const proposed = 1 + adaptive.beta * occ;
          if (Math.abs(proposed - mult[l.id]) * baseCost[l.id] > adaptive.hysteresis * baseCost[l.id] && baseCost[l.id] > 0) {
            mult[l.id] = proposed;
            changed.push(l.id);
          }
        }
        if (changed.length) {
          markers.push({ time: ev.t, type: "adaptive", target: changed.join(","), label: `reweight ${changed.join(", ")}` });
          installEpoch(ev.t, `adaptive reweight: ${changed.join(", ")}`, changed, "adaptive");
        }
        break;
      }
      case Kind.Gen: {
        const fi = ev.a;
        const p = pFlow.length;
        pFlow.push(fi);
        pBorn.push(ev.t);
        pHops.push(0);
        pAlive.push(1);
        f.generated[curBin * F + fi]++;
        atRouter(p, scenario.flows[fi].source, ev.t);
        const nextIdx = ++genPtr[fi];
        if (nextIdx < arrivals[fi].length) push(arrivals[fi][nextIdx], Kind.Gen, fi);
        break;
      }
      case Kind.Arrive:
        atRouter(ev.a, nodeIds[ev.b], ev.t);
        break;
    }
  }

  /* ---------- series & totals ---------- */
  const binsLat: number[][] = Array.from({ length: nBins }, () => []);
  const binsLatFlow: number[][][] = Array.from({ length: F }, () => Array.from({ length: nBins }, () => []));
  for (let i = 0; i < delT.length; i++) {
    const b = Math.min(nBins - 1, Math.floor(delT[i] / binSec));
    binsLat[b].push(delL[i]);
    binsLatFlow[delF[i]][b].push(delL[i]);
  }
  const pct = (arr: number[], p: number) => percentileSorted(Float64Array.from(arr).sort(), p);
  const mbps = (count: number) => (count * PACKET_BITS) / binSec / 1e6;
  const series: RunResult["series"] = {
    p50: binsLat.map((a) => pct(a, 0.5)),
    p95: binsLat.map((a) => pct(a, 0.95)),
    throughputMbps: binsLat.map((a) => mbps(a.length)),
    perFlowP50: binsLatFlow.map((bins) => bins.map((a) => pct(a, 0.5))),
    perFlowP95: binsLatFlow.map((bins) => bins.map((a) => pct(a, 0.95))),
    perFlowThroughputMbps: binsLatFlow.map((bins) => bins.map((a) => mbps(a.length))),
  };

  let conservationMaxError = 0;
  for (let k = 0; k < nBins; k++) {
    for (let qi = 0; qi < Q; qi++) {
      const i = k * Q + qi;
      const nStart = k === 0 ? 0 : q.nEnd[(k - 1) * Q + qi];
      const err = q.attempted[i] - (q.served[i] + q.blocked[i] + q.flushed[i] + (q.nEnd[i] - nStart));
      conservationMaxError = Math.max(conservationMaxError, Math.abs(err));
    }
  }

  const sum = (a: Int32Array) => a.reduce((s, v) => s + v, 0);
  const allLat = Float64Array.from(delL).sort();
  const generated = sum(f.generated);
  const delivered = sum(f.delivered);
  const dropped = sum(f.dropped);
  const inFlight = pAlive.reduce((s, v) => s + v, 0);

  return {
    key: runKey(cfg),
    topologyId: topology.id,
    scenarioId: scenario.id,
    algorithm,
    seed,
    durationSec: horizon,
    binSec,
    nBins,
    queues,
    queueIndex,
    q,
    flows: scenario.flows,
    f,
    deliveries: { time: Float64Array.from(delT), flow: Int32Array.from(delF), latencyMs: Float64Array.from(delL) },
    series,
    epochs,
    markers: markers.sort((a, b) => a.time - b.time),
    totals: {
      generated,
      delivered,
      dropped,
      noRoute: sum(f.noRoute),
      ttl: ttlDrops,
      inFlight,
      linkAttempted: sum(q.attempted),
      linkBlocked: sum(q.blocked),
      linkFlushed: sum(q.flushed),
      controlMessages: epochs.reduce((s, e) => s + e.control.messages, 0),
      controlRounds: epochs.reduce((s, e) => s + e.control.rounds, 0),
      p50Ms: percentileSorted(allLat, 0.5),
      p95Ms: percentileSorted(allLat, 0.95),
      throughputMbps: (delivered * PACKET_BITS) / horizon / 1e6,
    },
    conservationMaxError,
  };
}

/* ------------------------------ Query helpers ----------------------------- */

/** Routing epoch in force at time t. */
export function epochAt(run: RunResult, t: number): RoutingEpoch {
  let e = run.epochs[0];
  for (const x of run.epochs) if (x.time <= t + 1e-9) e = x;
  return e;
}

/** Last epoch strictly before the most recent topology change at or before t. */
export function epochBefore(run: RunResult, epoch: RoutingEpoch): RoutingEpoch | null {
  const i = run.epochs.indexOf(epoch);
  return i > 0 ? run.epochs[i - 1] : null;
}

/** Index of the last completed bin at time t (−1 if none yet). */
export function completedBin(run: RunResult, t: number): number {
  return Math.min(run.nBins - 1, Math.floor(t / run.binSec + 1e-9) - 1);
}

export interface QueueWindowStats {
  attempted: number;
  admitted: number;
  blocked: number;
  flushed: number;
  served: number;
  dropped: number;
  /** Occupancy n at end of the window (packets in system, incl. in service). */
  inSystem: number;
  /** Offered utilization ρ = attempted / (μ · window); null if window is empty. */
  rho: number | null;
  meanResidenceMs: number | null;
  meanWaitMs: number | null;
  servedPps: number;
}

/** Counters for queue qi summed over bins [fromBin, toBin]. */
export function queueStats(run: RunResult, qi: number, fromBin: number, toBin: number): QueueWindowStats {
  const Q = run.queues.length;
  const s = { attempted: 0, admitted: 0, blocked: 0, flushed: 0, served: 0, res: 0, wait: 0 };
  const lo = Math.max(0, fromBin);
  const hi = Math.min(run.nBins - 1, toBin);
  for (let b = lo; b <= hi; b++) {
    const i = b * Q + qi;
    s.attempted += run.q.attempted[i];
    s.admitted += run.q.admitted[i];
    s.blocked += run.q.blocked[i];
    s.flushed += run.q.flushed[i];
    s.served += run.q.served[i];
    s.res += run.q.residenceSumMs[i];
    s.wait += run.q.waitSumMs[i];
  }
  const windowSec = hi >= lo ? (hi - lo + 1) * run.binSec : 0;
  const mu = run.queues[qi].mu;
  return {
    attempted: s.attempted,
    admitted: s.admitted,
    blocked: s.blocked,
    flushed: s.flushed,
    served: s.served,
    dropped: s.blocked + s.flushed,
    inSystem: hi >= 0 && hi >= lo ? run.q.nEnd[hi * Q + qi] : 0,
    rho: windowSec > 0 ? s.attempted / (mu * windowSec) : null,
    meanResidenceMs: s.admitted > 0 ? s.res / s.admitted : null,
    meanWaitMs: s.admitted > 0 ? s.wait / s.admitted : null,
    servedPps: windowSec > 0 ? s.served / windowSec : 0,
  };
}

/** Flow counters summed over bins [fromBin, toBin] (all flows if fi = -1). */
export function flowStats(run: RunResult, fi: number, fromBin: number, toBin: number) {
  const F = run.flows.length;
  const s = { generated: 0, delivered: 0, dropped: 0, noRoute: 0 };
  for (let b = Math.max(0, fromBin); b <= Math.min(run.nBins - 1, toBin); b++) {
    for (let j = 0; j < F; j++) {
      if (fi >= 0 && j !== fi) continue;
      const i = b * F + j;
      s.generated += run.f.generated[i];
      s.delivered += run.f.delivered[i];
      s.dropped += run.f.dropped[i];
      s.noRoute += run.f.noRoute[i];
    }
  }
  return s;
}

/** Delivered-packet latency samples in [t0, t1) for one flow (or all if fi = -1). */
export function latencySamples(run: RunResult, t0: number, t1: number, fi = -1): number[] {
  const out: number[] = [];
  const { time, flow, latencyMs } = run.deliveries;
  for (let i = 0; i < time.length; i++) {
    if (time[i] < t0) continue;
    if (time[i] >= t1) break;
    if (fi >= 0 && flow[i] !== fi) continue;
    out.push(latencyMs[i]);
  }
  return out;
}
