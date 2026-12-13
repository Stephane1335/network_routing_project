/**
 * Automated verification suite — Section IV of the proposal.
 * C1–C4: correctness against closed-form / cross-algorithm references.
 * B1–B5: boundary and reliability conditions.
 */
import { describe, expect, it } from "vitest";
import { ABILENE, LAB6, METRO16, SCENARIOS, TOPOLOGIES, getTopology } from "../data/presets";
import { normalizeLink, validateFlows, validateTopology } from "../data/validate";
import { distanceVectorConvergence, linkStateConvergence } from "../engine/convergence";
import { mulberry32 } from "../engine/prng";
import { fmtNA, fmtPct, lossRatio, mm1Analytic, mm1kBlocking, percentile, serviceRatePps } from "../engine/queueing";
import { allDestinationTrees, bellmanFord, buildGraph, dijkstra, formatCost, kCheapestPaths, shortestRoute } from "../engine/routing";
import { epochAt, queueStats, simulate, type RunResult } from "../engine/simulator";
import { createAppStore, dataOf, initialStateFor } from "../state/store";
import type { Link, Scenario, Topology } from "../types/model";

const ids = (t: Topology) => t.nodes.map((n) => n.id);
const withDown = (t: Topology, down: string[]): Link[] => t.links.map((l) => (down.includes(l.id) ? { ...l, status: "down" as const } : l));

/** Two-router benchmark topology: one 12 Mbps link (μ = 1000 pps), K configurable, zero propagation. */
function benchTopology(K: number, bandwidthMbps = 12): Topology {
  return {
    id: `bench-${K}-${bandwidthMbps}`,
    name: "bench",
    description: "",
    provenance: "synthetic",
    provenanceNotes: [],
    syntheticPropagationMs: 0,
    nodes: [
      { id: "X", label: "X", x: 0, y: 0, locationStatus: "synthetic" },
      { id: "Y", label: "Y", x: 1, y: 0, locationStatus: "synthetic" },
    ],
    links: [{ id: "X-Y", source: "X", target: "Y", cost: 1, bandwidthMbps, distanceKm: 0, bufferCapacity: K, status: "up", sourceTag: "synthetic" }],
  };
}
function benchScenario(t: Topology, ratePps: number, durationSec: number, seed = 1): Scenario {
  return {
    id: `bench-${ratePps}`,
    name: "bench",
    topologyId: t.id,
    description: "",
    durationSec,
    defaultSeed: seed,
    defaultSource: "X",
    defaultDestination: "Y",
    flows: [{ id: "f", source: "X", destination: "Y", ratePps, startSec: 0, endSec: durationSec }],
    events: [],
  };
}

/* ================================================================== */

describe("C1 — baseline and reroute costs on the 6-router preset", () => {
  it("baseline A→F is A-C-E-F with cost 2+3+7 = 12 (both algorithms)", () => {
    const g = buildGraph(ids(LAB6), LAB6.links);
    for (const algo of ["dijkstra", "bellman-ford"] as const) {
      const r = shortestRoute(g, "A", "F", algo);
      expect(r.path).toEqual(["A", "C", "E", "F"]);
      expect(r.cost).toBe(12);
      expect(r.hops).toBe(3);
    }
  });

  it("with E-F disabled, A→F reroutes to A-C-E-D-F with cost 2+3+4+11 = 20", () => {
    const g = buildGraph(ids(LAB6), withDown(LAB6, ["E-F"]));
    for (const algo of ["dijkstra", "bellman-ford"] as const) {
      const r = shortestRoute(g, "A", "F", algo);
      expect(r.path).toEqual(["A", "C", "E", "D", "F"]);
      expect(r.cost).toBe(20);
    }
  });

  it("the simulator installs the same routes before and during the E-F failure", () => {
    const run = simulate({ topology: LAB6, scenario: SCENARIOS.find((s) => s.id === "lab6-story")!, algorithm: "dijkstra", seed: 42 });
    const route = (t: number) => {
      const e = epochAt(run, t);
      const trees = e.trees;
      const path = ["A"];
      while (path[path.length - 1] !== "F") path.push(trees.F.parent[path[path.length - 1]]!);
      return { path, cost: trees.F.dist.A };
    };
    expect(route(10)).toEqual({ path: ["A", "C", "E", "F"], cost: 12 });
    expect(route(35)).toEqual({ path: ["A", "C", "E", "D", "F"], cost: 20 });
    expect(route(50)).toEqual({ path: ["A", "C", "E", "F"], cost: 12 });
  });

  it("candidate path ranking puts the optimum first with exact costs", () => {
    const g = buildGraph(ids(LAB6), LAB6.links);
    const paths = kCheapestPaths(g, "A", "F", 5);
    expect(paths[0]).toMatchObject({ path: ["A", "C", "E", "F"], cost: 12, hops: 3 });
    for (let i = 1; i < paths.length; i++) expect(paths[i].cost).toBeGreaterThanOrEqual(paths[i - 1].cost);
  });
});

describe("C2 — M/M/1/K discrete-event engine vs analytical M/M/1 benchmark", () => {
  it("μ from bandwidth: b = 12 Mbps → μ = 1000 packets/s", () => {
    expect(serviceRatePps(12)).toBe(1000);
  });

  it("λ=500, μ=1000, K=200: warmed-up W ≈ 2 ms and Wq ≈ 1 ms within 10%", () => {
    const analytic = mm1Analytic(500, 1000)!;
    expect(analytic.W_ms).toBeCloseTo(2, 12);
    expect(analytic.Wq_ms).toBeCloseTo(1, 12);
    const topo = benchTopology(200);
    for (const seed of [1, 2, 3]) {
      const run = simulate({ topology: topo, scenario: benchScenario(topo, 500, 400, seed), algorithm: "dijkstra", seed });
      const qi = run.queueIndex["X>Y"];
      const warm = Math.round(20 / run.binSec);
      const s = queueStats(run, qi, warm, run.nBins - 1);
      expect(s.admitted).toBeGreaterThan(150_000);
      expect(Math.abs(s.meanResidenceMs! - 2) / 2).toBeLessThan(0.1);
      expect(Math.abs(s.meanWaitMs! - 1) / 1).toBeLessThan(0.1);
      // With K = 200 and ρ = 0.5 blocking is ~1e-60: nothing should be dropped.
      expect(s.blocked).toBe(0);
      // End-to-end latency here equals the residence time (zero propagation).
      expect(Math.abs(run.totals.p50Ms! - 2 * Math.LN2) / (2 * Math.LN2)).toBeLessThan(0.1);
    }
  });
});

describe("C3 — exact packet conservation A = S + D + (n_end − n_start)", () => {
  const runs: RunResult[] = [];
  for (const scenario of SCENARIOS) {
    for (const algorithm of ["dijkstra", "bellman-ford", "adaptive"] as const) {
      runs.push(simulate({ topology: getTopology(scenario.topologyId), scenario, algorithm, seed: scenario.defaultSeed }));
    }
  }

  it.each(runs.map((r) => [r.key, r] as const))("%s: zero error on every link and every interval", (_k, run) => {
    const Q = run.queues.length;
    let checked = 0;
    for (let b = 0; b < run.nBins; b++) {
      for (let qi = 0; qi < Q; qi++) {
        const i = b * Q + qi;
        const nStart = b === 0 ? 0 : run.q.nEnd[i - Q];
        const A = run.q.attempted[i];
        const S = run.q.served[i];
        const D = run.q.blocked[i] + run.q.flushed[i];
        expect(A - (S + D + (run.q.nEnd[i] - nStart))).toBe(0);
        expect(run.q.nEnd[i]).toBeGreaterThanOrEqual(0);
        expect(run.q.nEnd[i]).toBeLessThanOrEqual(run.queues[qi].K);
        checked++;
      }
    }
    expect(checked).toBe(run.nBins * Q);
    expect(run.conservationMaxError).toBe(0);
    // End-to-end: generated = delivered + dropped + in flight.
    expect(run.totals.generated).toBe(run.totals.delivered + run.totals.dropped + run.totals.inFlight);
  });

  it("conservation also holds over arbitrary multi-bin intervals", () => {
    const run = runs[0];
    const qi = run.queueIndex["C>E"];
    for (const [lo, hi] of [[0, 9], [10, 59], [30, 89], [0, run.nBins - 1]]) {
      const s = queueStats(run, qi, lo, hi);
      const nStart = lo === 0 ? 0 : run.q.nEnd[(lo - 1) * run.queues.length + qi];
      expect(s.attempted).toBe(s.served + s.dropped + (s.inSystem - nStart));
    }
  });
});

describe("C4 — Bellman-Ford and Dijkstra agree on nonnegative graphs", () => {
  const graphs: { name: string; nodes: string[]; links: Link[] }[] = TOPOLOGIES.map((t) => ({ name: t.id, nodes: ids(t), links: t.links }));
  const rng = mulberry32(2024);
  for (let gi = 0; gi < 40; gi++) {
    const n = 4 + Math.floor(rng() * 14);
    const nodes = Array.from({ length: n }, (_, i) => `N${i}`);
    const links: Link[] = [];
    const seen = new Set<string>();
    const m = Math.floor(n * (1 + rng() * 2));
    for (let j = 0; j < m; j++) {
      const a = Math.floor(rng() * n);
      const b = Math.floor(rng() * n);
      if (a === b || seen.has(`${Math.min(a, b)}-${Math.max(a, b)}`)) continue;
      seen.add(`${Math.min(a, b)}-${Math.max(a, b)}`);
      const zero = rng() < 0.1;
      links.push({ id: `L${j}`, source: nodes[a], target: nodes[b], cost: zero ? 0 : Math.floor(rng() * 20) + (rng() < 0.3 ? 0.5 : 0), bandwidthMbps: 10, bufferCapacity: 10, status: rng() < 0.1 ? "down" : "up", sourceTag: "synthetic" });
    }
    graphs.push({ name: `random-${gi}`, nodes, links });
  }

  it.each(graphs.map((g) => [g.name, g] as const))("%s: identical all-pairs minimum costs and trees", (_n, gdef) => {
    const g = buildGraph(gdef.nodes, gdef.links);
    for (const s of g.nodes) {
      const d = dijkstra(g, s).tree;
      const bf = bellmanFord(g, s);
      for (const v of g.nodes) expect(bf.tree.dist[v]).toBe(d.dist[v]);
      expect(bf.tree.parent).toEqual(d.parent);
      expect(bf.rounds.length).toBeLessThanOrEqual(g.nodes.length + 1);
    }
  });

  it("converged distance-vector control plane matches Dijkstra on every preset", () => {
    for (const t of TOPOLOGIES) {
      const g = buildGraph(ids(t), t.links);
      const dv = distanceVectorConvergence(g, null, g.nodes, t.nodes[0].id);
      for (const s of g.nodes) {
        const d = dijkstra(g, s).tree.dist;
        for (const v of g.nodes) expect(dv.table[s][v]).toBe(d[v]);
      }
    }
  });

  it("whole simulations under Dijkstra and Bellman-Ford are identical (same routes, same seed)", () => {
    const sc = SCENARIOS.find((s) => s.id === "metro-story")!;
    const a = simulate({ topology: METRO16, scenario: sc, algorithm: "dijkstra", seed: 9 });
    const b = simulate({ topology: METRO16, scenario: sc, algorithm: "bellman-ford", seed: 9 });
    expect(Array.from(b.deliveries.latencyMs)).toEqual(Array.from(a.deliveries.latencyMs));
    expect(b.totals.dropped).toBe(a.totals.dropped);
    // Only the modeled control-plane cost differs.
    expect(b.totals.controlMessages).not.toBe(a.totals.controlMessages);
  });
});

/* ================================================================== */

describe("B1 — disconnected router A reports Unreachable and N/A", () => {
  it("routing returns unreachable, infinite cost formatted as N/A (never 0)", () => {
    const g = buildGraph(ids(LAB6), withDown(LAB6, ["A-B", "A-C"]));
    for (const algo of ["dijkstra", "bellman-ford"] as const) {
      const r = shortestRoute(g, "A", "F", algo);
      expect(r.reachable).toBe(false);
      expect(r.path).toBeNull();
      expect(r.hops).toBeNull();
      expect(r.cost).toBe(Infinity);
      expect(formatCost(r.cost)).toBe("N/A");
    }
    expect(kCheapestPaths(g, "A", "F")).toEqual([]);
    const trees = allDestinationTrees(g, "dijkstra");
    expect(trees.F.parent.A).toBeNull();
  });

  it("the simulator drops packets as no-route while A is isolated, and delay is N/A (no samples)", () => {
    const sc = SCENARIOS.find((s) => s.id === "lab6-isolate")!;
    const run = simulate({ topology: LAB6, scenario: sc, algorithm: "dijkstra", seed: 7 });
    // Bins fully inside [11 s, 19 s): A isolated and earlier packets already drained.
    const lo = Math.round(11 / run.binSec);
    const hi = Math.round(19 / run.binSec) - 1;
    let generated = 0;
    let noRoute = 0;
    let delivered = 0;
    for (let b = lo; b <= hi; b++) {
      generated += run.f.generated[b];
      noRoute += run.f.noRoute[b];
      delivered += run.f.delivered[b];
    }
    expect(generated).toBeGreaterThan(0);
    expect(noRoute).toBe(generated);
    expect(delivered).toBe(0);
    expect(run.series.p95[lo + 2]).toBeNull();
    expect(fmtNA(run.series.p95[lo + 2])).toBe("N/A");
    // Deliveries resume after recovery.
    expect(run.series.p50[Math.round(25 / run.binSec)]).not.toBeNull();
    // A 2-link cut from cold detection: the isolated router is never reached by the flood.
    const e = epochAt(run, 15);
    expect(e.trees.F.dist.A).toBe(Infinity);
  });
});

describe("B2 — zero offered load", () => {
  it("λ = 0 gives zero backlog, zero drops, loss ratio N/A (not 0%)", () => {
    const topo = benchTopology(10);
    const run = simulate({ topology: topo, scenario: benchScenario(topo, 0, 20), algorithm: "dijkstra", seed: 1 });
    expect(run.totals.generated).toBe(0);
    expect(run.totals.dropped).toBe(0);
    expect(Math.max(...run.q.nEnd)).toBe(0);
    const s = queueStats(run, run.queueIndex["X>Y"], 0, run.nBins - 1);
    expect(s.attempted).toBe(0);
    expect(s.dropped).toBe(0);
    expect(lossRatio(s.dropped, s.attempted)).toBeNull();
    expect(fmtPct(lossRatio(s.dropped, s.attempted))).toBe("N/A");
    expect(s.meanResidenceMs).toBeNull();
    expect(run.totals.p95Ms).toBeNull();
    expect(percentile([], 0.95)).toBeNull();
  });
});

describe("B3 — overload regime (λ > μ, finite K)", () => {
  it("λ=1500 > μ=1000, K=20: bounded queue, positive drops, no μ−λ division", () => {
    expect(mm1Analytic(1500, 1000)).toBeNull(); // the infinite-buffer formula is refused
    const topo = benchTopology(20);
    const run = simulate({ topology: topo, scenario: benchScenario(topo, 1500, 200), algorithm: "dijkstra", seed: 5 });
    const qi = run.queueIndex["X>Y"];
    const s = queueStats(run, qi, 20, run.nBins - 1);
    expect(Math.max(...run.q.nEnd)).toBeLessThanOrEqual(20);
    expect(s.blocked).toBeGreaterThan(0);
    expect(s.rho!).toBeGreaterThan(1); // offered ρ is reported unclipped
    for (const v of [s.meanResidenceMs!, s.meanWaitMs!, run.totals.p95Ms!]) expect(Number.isFinite(v)).toBe(true);
    // Blocking probability matches the M/M/1/K stationary value within 5%.
    const pk = mm1kBlocking(1500, 1000, 20);
    expect(Math.abs(s.blocked / s.attempted - pk) / pk).toBeLessThan(0.05);
    // Throughput is capped by μ.
    expect(s.served / ((run.nBins - 20) * run.binSec)).toBeLessThan(1000 * 1.02);
  });
});

describe("B4 — schema validation rejects invalid records", () => {
  const good = (): Topology => structuredClone(LAB6);
  const reject = (mutate: (t: Topology) => void, pattern: RegExp) => {
    const t = good();
    mutate(t);
    const r = validateTopology(t);
    expect(r.ok).toBe(false);
    expect(r.errors.join("\n")).toMatch(pattern);
  };

  it("accepts every built-in preset", () => {
    for (const t of [LAB6, METRO16, ABILENE]) expect(validateTopology(t)).toEqual({ ok: true, errors: [] });
  });
  it("rejects negative cost", () => reject((t) => (t.links[0].cost = -1), /cost must be ≥ 0/));
  it("rejects NaN cost", () => reject((t) => (t.links[0].cost = NaN), /finite/));
  it("rejects Infinity cost", () => reject((t) => (t.links[0].cost = Infinity), /finite/));
  it("rejects missing endpoint", () => reject((t) => (t.links[0].target = ""), /missing or unknown target/));
  it("rejects unknown endpoint", () => reject((t) => (t.links[0].source = "Z"), /unknown source/));
  it("rejects zero capacity on an active link", () => reject((t) => (t.links[0].bandwidthMbps = 0), /zero capacity/));
  it("rejects missing / NaN / Infinity capacity", () => {
    reject((t) => ((t.links[0] as Partial<Link>).bandwidthMbps = undefined), /bandwidthMbps/);
    reject((t) => (t.links[0].bandwidthMbps = NaN), /bandwidthMbps/);
    reject((t) => (t.links[0].bandwidthMbps = Infinity), /bandwidthMbps/);
  });
  it("rejects invalid buffers", () => {
    reject((t) => (t.links[0].bufferCapacity = 0), /bufferCapacity/);
    reject((t) => (t.links[0].bufferCapacity = 2.5), /bufferCapacity/);
  });
  it("rejects duplicate undirected links (either orientation) and duplicate ids", () => {
    reject((t) => t.links.push({ ...t.links[0], id: "dup", source: t.links[0].target, target: t.links[0].source }), /duplicate undirected/);
    reject((t) => t.links.push({ ...t.links[1], id: t.links[0].id, source: "A", target: "F" }), /duplicate id/);
  });
  it("rejects non-finite node coordinates", () => reject((t) => (t.nodes[0].x = NaN), /finite/));
  it("rejects malformed flow time ranges and rates", () => {
    const nodes = new Set(ids(LAB6));
    expect(validateFlows([{ id: "f", source: "A", destination: "F", ratePps: 10, startSec: 5, endSec: 5 }], nodes).join()).toMatch(/malformed/);
    expect(validateFlows([{ id: "f", source: "A", destination: "F", ratePps: 10, startSec: NaN, endSec: 5 }], nodes).join()).toMatch(/malformed/);
    expect(validateFlows([{ id: "f", source: "A", destination: "F", ratePps: -1, startSec: 0, endSec: 5 }], nodes).join()).toMatch(/ratePps/);
  });
  it("normalizes string inputs before validation", () => {
    const l = normalizeLink({ id: " x ", source: "A", target: "F", cost: "3", bandwidthMbps: "10", bufferCapacity: "5", status: "up" });
    expect(l).toMatchObject({ id: "x", cost: 3, bandwidthMbps: 10, bufferCapacity: 5, sourceTag: "synthetic" });
  });
});

describe("B5 — deterministic reset and playback transitions", () => {
  it("same seed → bit-identical runs; different seed → different trace", () => {
    const sc = SCENARIOS[0];
    const a = simulate({ topology: LAB6, scenario: sc, algorithm: "adaptive", seed: 11 });
    const b = simulate({ topology: LAB6, scenario: sc, algorithm: "adaptive", seed: 11 });
    const c = simulate({ topology: LAB6, scenario: sc, algorithm: "adaptive", seed: 12 });
    expect(Array.from(b.deliveries.latencyMs)).toEqual(Array.from(a.deliveries.latencyMs));
    expect(Array.from(b.q.nEnd)).toEqual(Array.from(a.q.nEnd));
    expect(b.epochs.map((e) => e.time)).toEqual(a.epochs.map((e) => e.time));
    expect(c.totals.generated).not.toBe(a.totals.generated);
  });

  it("all policies see the same offered traffic trace for a seed", () => {
    const sc = SCENARIOS[0];
    const gens = (["dijkstra", "bellman-ford", "adaptive"] as const).map((algorithm) =>
      Array.from(simulate({ topology: LAB6, scenario: sc, algorithm, seed: 3 }).f.generated),
    );
    expect(gens[1]).toEqual(gens[0]);
    expect(gens[2]).toEqual(gens[0]);
  });

  it("play / step / tick / reset transitions are deterministic and reset restores defaults", () => {
    const script = (store: ReturnType<typeof createAppStore>) => {
      const s = store.getState;
      s().setAlgorithm("bellman-ford");
      s().selectRouter("C");
      s().setCostOverride("A-C", 9);
      s().play();
      for (let i = 0; i < 10; i++) s().tick(0.1);
      s().step();
      s().stepBack();
      s().step(2);
      s().goToStage(2);
      return dataOf(s());
    };
    const x = createAppStore();
    const y = createAppStore();
    const ax = script(x);
    const ay = script(y);
    expect(ax).toEqual(ay);
    expect(ax.simulationTime).toBe(42); // stage 3 representative time
    expect(ax.playbackState).toBe("paused");

    x.getState().reset();
    expect(dataOf(x.getState())).toEqual(initialStateFor("lab6-story", { algorithm: "bellman-ford" }));
    expect(x.getState().costOverrides).toEqual({});
    expect(x.getState().simulationTime).toBe(0);
  });

  it("playback clamps at the scenario end and pauses; step never leaves [0, duration]", () => {
    const st = createAppStore();
    const s = st.getState;
    s().play();
    s().tick(1000);
    expect(s().simulationTime).toBe(60);
    expect(s().playbackState).toBe("paused");
    s().step(5);
    expect(s().simulationTime).toBe(60);
    s().setTime(-4);
    expect(s().simulationTime).toBe(0);
    s().stepBack();
    expect(s().simulationTime).toBe(0);
    s().tick(1); // paused: no movement
    expect(s().simulationTime).toBe(0);
  });
});

describe("Modeled control plane (rounds / messages, no fake milliseconds)", () => {
  it("link-state flood after E-F failure reaches every router and is loop-free", () => {
    const before = buildGraph(ids(LAB6), LAB6.links);
    const after = buildGraph(ids(LAB6), withDown(LAB6, ["E-F"]));
    const tr = linkStateConvergence(before, after, ["E", "F"], "F");
    expect(tr.rounds).toBeGreaterThan(0);
    expect(tr.messages).toBe(tr.perRound.reduce((s, r) => s + r.messages, 0));
    const final = tr.perRound[tr.perRound.length - 1].nextHop;
    expect(final.E).toBe("D");
    expect(final.A).toBe("C");
  });

  it("distance-vector shows count-to-infinity when A is isolated (stale tables)", () => {
    const before = buildGraph(ids(LAB6), withDown(LAB6, ["A-B"]));
    const after = buildGraph(ids(LAB6), withDown(LAB6, ["A-B", "A-C"]));
    const start = Object.fromEntries(before.nodes.map((v) => [v, dijkstra(before, v).tree.dist]));
    const dv = distanceVectorConvergence(after, start, ["A", "C"], "A");
    expect(dv.trace.countToInfinity).toBe(true);
    for (const v of after.nodes) if (v !== "A") expect(dv.table[v].A).toBe(Infinity);
  });
});
