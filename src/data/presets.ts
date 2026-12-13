import type { Link, RouterNode, Scenario, Topology } from "../types/model";
import { assertValidTopology, validateScenario } from "./validate";

/* ------------------------------------------------------------------ */
/* Preset 1 — 6-router Packet Path Lab baseline                        */
/* ------------------------------------------------------------------ */

const lab6Nodes: RouterNode[] = [
  { id: "A", label: "A", x: 8, y: 50, locationStatus: "synthetic" },
  { id: "B", label: "B", x: 34, y: 16, locationStatus: "synthetic" },
  { id: "C", label: "C", x: 34, y: 84, locationStatus: "synthetic" },
  { id: "D", label: "D", x: 66, y: 16, locationStatus: "synthetic" },
  { id: "E", label: "E", x: 66, y: 84, locationStatus: "synthetic" },
  { id: "F", label: "F", x: 92, y: 50, locationStatus: "synthetic" },
];

const lab = (id: string, source: string, target: string, cost: number): Link => ({
  id,
  source,
  target,
  cost,
  bandwidthMbps: 12, // μ = 12e6 / 12 000 = 1000 packets/s
  bufferCapacity: 50,
  status: "up",
  sourceTag: "synthetic",
});

/** Baseline A→F = A-C-E-F = 2+3+7 = 12; with E-F down: A-C-E-D-F = 2+3+4+11 = 20. */
export const LAB6: Topology = assertValidTopology({
  id: "lab6",
  name: "Preset 1 · 6-router baseline (Packet Path Lab)",
  description: "Six routers, eight undirected links. Baseline A→F costs 12; with E–F down the reroute A-C-E-D-F costs 20.",
  provenance: "synthetic",
  provenanceNotes: [
    "Synthetic teaching topology (Packet Path Lab).",
    "All links 12 Mbps (μ = 1000 pkt/s at 1500 B), K = 50 packets — synthetic.",
    "No verified distances: a synthetic 1 ms propagation delay per link is applied.",
  ],
  syntheticPropagationMs: 1,
  nodes: lab6Nodes,
  links: [
    lab("A-B", "A", "B", 3),
    lab("A-C", "A", "C", 2),
    lab("B-C", "B", "C", 5),
    lab("B-D", "B", "D", 7),
    lab("C-E", "C", "E", 3),
    lab("D-E", "D", "E", 4),
    lab("D-F", "D", "F", 11),
    lab("E-F", "E", "F", 7),
  ],
});

/* ------------------------------------------------------------------ */
/* Preset 2 — 16-router synthetic metro mesh                           */
/* ------------------------------------------------------------------ */

const metroNodes: RouterNode[] = Array.from({ length: 16 }, (_, i) => {
  const r = Math.floor(i / 4);
  const c = i % 4;
  const jitter = [[0, 2], [3, -2], [-2, 3], [1, -1]][(r + c) % 4];
  const id = `S${String(i + 1).padStart(2, "0")}`;
  return { id, label: id, x: 10 + c * 26.5 + jitter[0], y: 10 + r * 26.5 + jitter[1], locationStatus: "synthetic" as const };
});

const CORE = new Set(["S06", "S07", "S10", "S11"]);
const metro = (a: string, b: string, cost: number): Link => {
  const core = CORE.has(a) && CORE.has(b);
  return {
    id: `${a}-${b}`,
    source: a,
    target: b,
    cost,
    bandwidthMbps: core ? 24 : 12,
    bufferCapacity: core ? 64 : 40,
    status: "up",
    sourceTag: "synthetic",
  };
};

export const METRO16: Topology = assertValidTopology({
  id: "metro16",
  name: "Preset 2 · 16-router synthetic metro mesh",
  description: "A 4×4 metro mesh with a 24 Mbps core square and four express diagonals.",
  provenance: "synthetic",
  provenanceNotes: [
    "Fully synthetic topology, costs, capacities and buffers.",
    "Core links (S06/S07/S10/S11) 24 Mbps, K = 64; edge links 12 Mbps, K = 40 — synthetic.",
    "No verified distances: a synthetic 2 ms propagation delay per link is applied.",
  ],
  syntheticPropagationMs: 2,
  nodes: metroNodes,
  links: [
    metro("S01", "S02", 4), metro("S02", "S03", 3), metro("S03", "S04", 5),
    metro("S05", "S06", 2), metro("S06", "S07", 4), metro("S07", "S08", 3),
    metro("S09", "S10", 5), metro("S10", "S11", 2), metro("S11", "S12", 4),
    metro("S13", "S14", 3), metro("S14", "S15", 5), metro("S15", "S16", 2),
    metro("S01", "S05", 3), metro("S05", "S09", 4), metro("S09", "S13", 2),
    metro("S02", "S06", 5), metro("S06", "S10", 3), metro("S10", "S14", 4),
    metro("S03", "S07", 2), metro("S07", "S11", 3), metro("S11", "S15", 5),
    metro("S04", "S08", 4), metro("S08", "S12", 2), metro("S12", "S16", 3),
    metro("S06", "S11", 3), metro("S07", "S10", 4), metro("S01", "S06", 6), metro("S11", "S16", 6),
  ],
});

/* ------------------------------------------------------------------ */
/* Preset 3 — Abilene (Internet Topology Zoo connectivity)             */
/* ------------------------------------------------------------------ */

/**
 * Connectivity is taken verbatim from Topology Zoo `Abilene.graphml`
 * (Network "Abilene", 2005-02, source internet2.edu 200502-IS-AN.pdf):
 * 11 nodes, 14 links, every link labeled OC-192c. Layout x/y are the
 * file's schematic yFiles canvas positions, rescaled to 0–100 and nudged a
 * few units where labels collided. They are schematic, not geographic.
 */
const abileneNodes: RouterNode[] = [
  { id: "SEA", label: "Seattle", x: 11.9, y: 8.1 },
  { id: "SNV", label: "Sunnyvale", x: 6, y: 47.9 },
  { id: "LAX", label: "Los Angeles", x: 8.4, y: 62 },
  { id: "DEN", label: "Denver", x: 36.9, y: 51.5 },
  { id: "KSC", label: "Kansas City", x: 55.2, y: 57.3 },
  { id: "HOU", label: "Houston", x: 56.4, y: 91.9 },
  { id: "ATL", label: "Atlanta", x: 79.2, y: 71.8 },
  { id: "IND", label: "Indianapolis", x: 73.2, y: 51.9 },
  { id: "CHI", label: "Chicago", x: 66.4, y: 36.4 },
  { id: "WDC", label: "Washington DC", x: 90.2, y: 55.9 },
  { id: "NYC", label: "New York", x: 94, y: 34.5 },
].map((n) => ({ ...n, locationStatus: "approximate" as const }));

/** OC-192c ≈ 9953.28 Mbps, scaled 1:1000 so packet-level congestion is observable. */
const ABILENE_SCALED_MBPS = 9.95328;
const zoo = (a: string, b: string, cost: number): Link => ({
  id: `${a}-${b}`,
  source: a,
  target: b,
  cost,
  bandwidthMbps: ABILENE_SCALED_MBPS,
  bufferCapacity: 50,
  status: "up",
  sourceTag: "topology-zoo",
});

export const ABILENE: Topology = assertValidTopology({
  id: "abilene",
  name: "Preset 3 · Abilene backbone (Internet Topology Zoo)",
  description: "Observed connectivity of the 2005 Abilene/Internet2 IP backbone (11 routers, 14 links).",
  provenance: "topology-zoo",
  provenanceNotes: [
    "OBSERVED: node set and 14 links from Internet Topology Zoo Abilene.graphml (2005-02).",
    "Note: the Zoo file has 11 routers, one fewer than the 12-node target. No router was invented to pad it.",
    "SYNTHETIC: link rate scaled 1:1000 from OC-192c (9953.28 → 9.953 Mbps, μ ≈ 829 pkt/s).",
    "SYNTHETIC: cost ≈ approximate city-pair great-circle km ÷ 100 (rounded); not Abilene's real IGP metrics.",
    "SYNTHETIC: K = 50 packets; the Zoo file has no lat/long, so a synthetic 5 ms propagation delay per link is applied.",
  ],
  syntheticPropagationMs: 5,
  nodes: abileneNodes,
  links: [
    zoo("SEA", "SNV", 11), zoo("SEA", "DEN", 16), zoo("SNV", "LAX", 5), zoo("SNV", "DEN", 15),
    zoo("LAX", "HOU", 22), zoo("DEN", "KSC", 9), zoo("KSC", "HOU", 10), zoo("KSC", "IND", 7),
    zoo("HOU", "ATL", 11), zoo("ATL", "WDC", 9), zoo("ATL", "IND", 7), zoo("IND", "CHI", 3),
    zoo("CHI", "NYC", 11), zoo("WDC", "NYC", 3),
  ],
});

export const TOPOLOGIES: Topology[] = [LAB6, METRO16, ABILENE];

/* ------------------------------------------------------------------ */
/* Scenarios                                                           */
/* ------------------------------------------------------------------ */

const storyNarrative = (cutLabel: string): Scenario["narrative"] => [
  { title: "1. Baseline route", time: 12, caption: "Steady demand on least-cost routes. Utilization ρ stays below 1 and queues stay short." },
  { title: "2. Traffic surge", time: 27, caption: "A surge pushes offered load past capacity on a bottleneck (ρ > 1). The finite buffer fills and arrivals are blocked." },
  { title: "3. Link failure", time: 42, caption: `${cutLabel} fails. Routes are recomputed on Gₜ = (V, Eₜ), and traffic shifts to a longer path.` },
  { title: "4. Recovery", time: 58, caption: "The link recovers and the surge ends. Routes revert, backlog drains and loss returns toward zero." },
];

export const SCENARIOS: Scenario[] = [
  {
    id: "lab6-story",
    name: "Surge → E–F failure → recovery",
    topologyId: "lab6",
    description: "f01 A→F 500 pps and f02 B→E 300 pps; f01 surges to 800 pps at 15 s; E–F fails 30–45 s.",
    durationSec: 60,
    defaultSeed: 42,
    defaultSource: "A",
    defaultDestination: "F",
    flows: [
      { id: "f01", source: "A", destination: "F", ratePps: 500, startSec: 0, endSec: 60 },
      { id: "f02", source: "B", destination: "E", ratePps: 300, startSec: 0, endSec: 60 },
    ],
    events: [
      { scenario: "lab6-story", time: 15, type: "surge", target: "f01", value: 800, seed: 42 },
      { scenario: "lab6-story", time: 30, type: "link_cut", target: "E-F", seed: 42 },
      { scenario: "lab6-story", time: 45, type: "link_recover", target: "E-F", seed: 42 },
      { scenario: "lab6-story", time: 50, type: "surge", target: "f01", value: 500, seed: 42 },
    ],
    narrative: storyNarrative("Link E–F"),
  },
  {
    id: "lab6-isolate",
    name: "Isolate router A (B1 boundary)",
    topologyId: "lab6",
    description: "A-B and A-C fail at 10 s, so A→F becomes Unreachable. Both recover at 20 s.",
    durationSec: 30,
    defaultSeed: 7,
    defaultSource: "A",
    defaultDestination: "F",
    flows: [{ id: "f01", source: "A", destination: "F", ratePps: 500, startSec: 0, endSec: 30 }],
    events: [
      { scenario: "lab6-isolate", time: 10, type: "link_cut", target: "A-B", seed: 7 },
      { scenario: "lab6-isolate", time: 10, type: "link_cut", target: "A-C", seed: 7 },
      { scenario: "lab6-isolate", time: 20, type: "link_recover", target: "A-B", seed: 7 },
      { scenario: "lab6-isolate", time: 20, type: "link_recover", target: "A-C", seed: 7 },
    ],
  },
  {
    id: "metro-story",
    name: "Cross-metro surge → core diagonal failure",
    topologyId: "metro16",
    description: "Four cross-metro flows; f02 surges to 1000 pps at 15 s; core diagonal S06–S11 fails 30–45 s.",
    durationSec: 60,
    defaultSeed: 42,
    defaultSource: "S01",
    defaultDestination: "S16",
    flows: [
      { id: "f01", source: "S01", destination: "S16", ratePps: 600, startSec: 0, endSec: 60 },
      { id: "f02", source: "S04", destination: "S13", ratePps: 500, startSec: 0, endSec: 60 },
      { id: "f03", source: "S05", destination: "S12", ratePps: 400, startSec: 0, endSec: 60 },
      { id: "f04", source: "S13", destination: "S04", ratePps: 300, startSec: 0, endSec: 60 },
    ],
    events: [
      { scenario: "metro-story", time: 15, type: "surge", target: "f02", value: 1000, seed: 42 },
      { scenario: "metro-story", time: 30, type: "link_cut", target: "S06-S11", seed: 42 },
      { scenario: "metro-story", time: 45, type: "link_recover", target: "S06-S11", seed: 42 },
      { scenario: "metro-story", time: 50, type: "surge", target: "f02", value: 500, seed: 42 },
    ],
    narrative: storyNarrative("Core diagonal S06–S11"),
  },
  {
    id: "abilene-story",
    name: "Coast-to-coast surge → KSC–IND failure",
    topologyId: "abilene",
    description: "SEA→NYC surges to 900 pps at 15 s; Kansas City–Indianapolis fails 30–45 s.",
    durationSec: 60,
    defaultSeed: 42,
    defaultSource: "SEA",
    defaultDestination: "NYC",
    flows: [
      { id: "f01", source: "SEA", destination: "NYC", ratePps: 400, startSec: 0, endSec: 60 },
      { id: "f02", source: "LAX", destination: "WDC", ratePps: 300, startSec: 0, endSec: 60 },
      { id: "f03", source: "CHI", destination: "HOU", ratePps: 300, startSec: 0, endSec: 60 },
    ],
    events: [
      { scenario: "abilene-story", time: 15, type: "surge", target: "f01", value: 900, seed: 42 },
      { scenario: "abilene-story", time: 30, type: "link_cut", target: "KSC-IND", seed: 42 },
      { scenario: "abilene-story", time: 45, type: "link_recover", target: "KSC-IND", seed: 42 },
      { scenario: "abilene-story", time: 50, type: "surge", target: "f01", value: 400, seed: 42 },
    ],
    narrative: storyNarrative("Kansas City–Indianapolis"),
  },
];

for (const s of SCENARIOS) {
  const t = TOPOLOGIES.find((x) => x.id === s.topologyId);
  if (!t) throw new Error(`scenario ${s.id}: unknown topology`);
  const r = validateScenario(s, t);
  if (!r.ok) throw new Error(`Invalid scenario ${s.id}:\n${r.errors.join("\n")}`);
}

export const getTopology = (id: string): Topology => {
  const t = TOPOLOGIES.find((x) => x.id === id);
  if (!t) throw new Error(`Unknown topology ${id}`);
  return t;
};
export const getScenario = (id: string): Scenario => {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown scenario ${id}`);
  return s;
};
export const scenariosFor = (topologyId: string) => SCENARIOS.filter((s) => s.topologyId === topologyId);
