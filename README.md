# Network Routing and Resilience: Visualizing Congestion and Failure Recovery

CPS 5745 Data Visualization (Kean University), Project 2. This app merges the **Meshline** codebase with the **Packet Path Lab** proposal.

It is a single, state-driven React + TypeScript app. Nine synchronized views show how shortest-path routing, finite-buffer queues and link failures interact. Everything runs in the browser from a deterministic seeded simulation, with no login and no backend.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173/network_routing_scientific/
npm test           # Vitest verification suite (C1–C4, B1–B5)
npm run build      # type-check (tsc -b) + production bundle in dist/
npm run deploy     # publish dist/ to GitHub Pages (gh-pages)
```

Deep links: `?scenario=abilene-story&algo=bellman-ford&seed=42&stage=3` (also `t=<seconds>`, `motion=reduced`).

## Architecture

```
src/
  types/model.ts        Unified schema: RouterNode, Link, Flow, ScenarioEvent, Topology, Scenario
  data/validate.ts      Validation + normalization (rejects bad endpoints, duplicates, NaN/∞, negative cost, zero capacity, bad K, bad time ranges)
  data/presets.ts       3 topology presets + 4 scenarios (validated at load)
  engine/               Pure TypeScript, no React/DOM — runs under Node
    routing.ts          Dijkstra (step trace), Bellman-Ford (rounds + messages), canonical SPT, k-cheapest paths
    convergence.ts      Modeled control plane: link-state LSA flooding, distance-vector exchange (rounds/messages only)
    simulator.ts        Seeded discrete-event M/M/1/K network simulator + query helpers
    queueing.ts         μ, ρ, propagation, analytical M/M/1 & M/M/1/K benchmarks, loss/percentile rules
    prng.ts, heap.ts    mulberry32 PRNG with per-entity sub-streams; stable event heap
  state/store.ts        Single vanilla Zustand store (topology, scenario, selectedRouter, selectedEdge, source,
                        destination, algorithm, simulationTime, seed, playbackState, speed, reducedMotion,
                        frozenBeforeSnapshot, narrativeStage, costOverrides)
  state/runs.ts         Memoized runs keyed by (topology, scenario, algorithm, seed, cost overrides)
  components/           ControlsBar + views/View01…View09 (render only; read the store and engine outputs)
  tests/verification.test.ts
```

A whole scenario run is computed once per configuration (≈20–330 ms), then playback scrubs through the recorded 0.5 s intervals. Every view derives its state from the same `simulationTime`. That is what makes Play/Pause/Step/Reset, the narrative stages and chart scrubbing deterministic and synchronized.

## The nine views

| # | View | What it encodes |
|---|------|-----------------|
| 01 | Topology & animated packet flow | Router IDs, link cost labels, width ∝ bandwidth, color = offered ρ (hatched red + ▲ when ρ > 1), dashed × failed links, per-direction queue gauges n/K. Particle count ∝ served pkt/s and speed ∝ simulated residence + propagation time. Reduced motion swaps particles for static arrows plus pkt/s values. |
| 02 | Guided causal narrative | Baseline → Surge → Failure → Recovery. Each stage loads an exact time into all views, with live evidence (route, worst queue, loss, P95). |
| 03 | Algorithm trace & forwarding table | Step-by-step Dijkstra tentative distances or Bellman-Ford rounds with messages, the next-hop table of any router, and modeled rounds/messages. |
| 04 | Route-cost explorer | Zero-baseline bars of the k cheapest loop-free paths with exact end labels and a separate hops column. Cost sliders re-run the seeded simulation. |
| 05 | Global congestion matrix | N×N directed ρ heatmap. "none" means no link, never 0. Overload is hatched with its value unclipped. Clicking selects the link everywhere. |
| 06 | Queues & loss monitor | Ranked occupancy bars on [0, K], plus Attempted / Admitted / In system / Dropped / Loss fraction with explicit denominators. |
| 07 | Latency & throughput timelines | P50/P95 delivered latency (ms) and throughput (Mbps) against time (s) as two single-axis charts, with event markers. Click to scrub. |
| 08 | Failure & modeled convergence | Before/after shortest-path trees toward the destination, plus a per-router swimlane of next hops by modeled round. Uses the scenario event or the frozen “before” snapshot. |
| 09 | Policy & scenario evidence | Dijkstra vs Bellman-Ford vs Adaptive on the same topology, traffic and seed: an exact table and aligned small multiples. |

**Keyboard:** <kbd>Space</kbd> play/pause · <kbd>←</kbd>/<kbd>→</kbd> step 0.5 s · <kbd>R</kbd> reset · <kbd>M</kbd> reduced motion · <kbd>F</kbd> freeze before · <kbd>1</kbd>–<kbd>4</kbd> story stages. Routers, links and matrix cells are focusable and activate with Enter/Space. The OS “reduce motion” setting is honored on load. Color is never the only encoding: overloads use hatching plus ▲ and a value, failures use dashes plus ×, and algorithms use circle/square/triangle glyphs. The categorical palette was validated for CVD separation and ≥ 3:1 contrast on the panel surface.

## Model assumptions

- **Packets:** fixed 1500 B (12 000 bit). **Service rate** μₑ = 10⁶·bₑ / 12 000 pkt/s. **Utilization** ρₑ = λₑ/μₑ, measured as offered arrivals over a trailing 2 s window and never clipped.
- **Queues:** each direction of every full-duplex link is a FIFO **M/M/1/K** queue with seeded exponential inter-arrival and service times. K counts the packet in service. An arrival that finds n = K is **blocked** and only admitted packets enter. Departures use the exact Lindley recursion. On a link failure, the packets queued on it are counted as dropped (“flushed”).
- **Traffic:** Poisson flows with piecewise-constant λ (surge events). Each flow has its own seeded stream, so all three policies see the identical arrival trace for a seed.
- **Propagation:** dₑ / (200 km/ms) when a verified `distanceKm` exists. Otherwise a labeled synthetic per-link delay applies. Screen geometry is never used.
- **Statistics:** loss = Σ dropped / Σ attempted, shown as **N/A** when nothing was attempted. P50/P95 use nearest rank on retained delivered-packet samples and are never averaged. Unreachable routes report **Unreachable** and **N/A**, never 0. The infinite-buffer formula 1/(μ−λ) is used only as the C2 benchmark with λ < μ.
- **Routing:** hop-by-hop forwarding on destination-rooted shortest-path trees over Gₜ = (V, Eₜ). Ties break deterministically (cost, then hops, then lexicographic predecessor), so Dijkstra and Bellman-Ford install identical trees.
- **Control plane (modeled):** the data plane installs converged tables at the event instant. Convergence cost is reported in synchronous **rounds and messages**, not milliseconds. Link-state floods one LSA per adjacent router. Distance-vector exchange starts from stale tables with no split horizon, so count-to-infinity can appear (∞ capped at Σcₑ + 1).
- **Adaptive heuristic (experimental):** every 2 s, wₑ = cₑ·(1 + 4·n̄/K) from the mean occupancy over the interval. A new weight is adopted only when the multiplier moves by more than 0.5 (hysteresis). It can lose to static routing, as it does on Abilene, and View 09 shows that.

## Presets and provenance

| Preset | Provenance | Notes |
|---|---|---|
| 1 · 6-router baseline | Synthetic | A–F, 8 links. Baseline A→F = A-C-E-F = 2+3+7 = **12**. With E–F down, A-C-E-D-F = 2+3+4+11 = **20**. All links 12 Mbps (μ = 1000 pkt/s), K = 50, synthetic 1 ms propagation. |
| 2 · 16-router metro mesh | Synthetic | 4×4 mesh with a 24 Mbps core square and express diagonals. Every value is synthetic. |
| 3 · Abilene | **Observed connectivity** (Internet Topology Zoo `Abilene.graphml`, 2005-02) + synthetic load | 11 routers and 14 links, verbatim from the Zoo file. Rate is scaled 1:1000 from OC-192c. Costs come from approximate city-pair distance. K = 50. Propagation is a synthetic 5 ms because the file has no coordinates. |

The UI marks each topology with a **Synthetic** or **Observed topology · synthetic load** badge, and its tooltip lists every assumption.

Known deviations, documented rather than hidden:
- The Abilene file has **11** routers, one fewer than the 12-node target for the expanded presets. No router was invented to pad it.
- In Preset 1, only the five weights fixed by the specification are taken from it (A-C, C-E, E-F, E-D, D-F). The side links **A-B = 3, B-C = 5, B-D = 7** were chosen here so that both optima are unique. Replace them if the original Packet Path Lab file differs.

## Verification suite (`npm test`)

| ID | Check |
|---|---|
| C1 | A→F baseline A-C-E-F = 12. With E–F down, A-C-E-D-F = 20 (both algorithms and inside the simulator). |
| C2 | λ = 500, μ = 1000 (b = 12 Mbps), K = 200: warmed-up W ≈ 2 ms and W_q ≈ 1 ms within 10 % across 3 seeds. |
| C3 | A = S + D + (n_end − n_start) with **zero** error for every queue and every interval, across all scenarios × algorithms, plus end-to-end conservation. |
| C4 | Bellman-Ford = Dijkstra (costs and trees) on all presets and 40 random nonnegative graphs. The converged DV control plane matches too. |
| B1 | A isolated (A-B, A-C down): Unreachable, cost ∞ shown as N/A, no candidate paths, no-route drops, latency N/A. |
| B2 | λ = 0: zero backlog, zero drops, loss N/A (not 0 %), P95 N/A. |
| B3 | λ = 1500 > μ = 1000, K = 20: n ≤ K, positive drops, unclipped ρ > 1, finite delays, blocking within 5 % of the M/M/1/K closed form. |
| B4 | The validator rejects negative, NaN and ∞ costs, missing or unknown endpoints, zero, missing or non-finite capacity, bad K, duplicate links and malformed flow time ranges. |
| B5 | Same seed gives bit-identical runs. Policies share one traffic trace. Store play/tick/step/reset transitions are deterministic and clamp to [0, duration]. |
