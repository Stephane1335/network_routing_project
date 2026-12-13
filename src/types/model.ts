/**
 * Unified data schema for the Network Routing & Resilience lab.
 *
 * All four record types (nodes, links, flows, events) are plain data so the
 * pure engines in `src/engine/` can run under Node (Vitest) without React.
 */

/** How trustworthy a router's drawn position is. Layout only; never used for delay. */
export type LocationStatus = "verified" | "approximate" | "synthetic";

export interface RouterNode {
  id: string;
  label: string;
  /** Layout coordinate in a 0–100 canvas space (screen geometry, never physics). */
  x: number;
  /** Layout coordinate in a 0–100 canvas space (screen geometry, never physics). */
  y: number;
  locationStatus: LocationStatus;
}

export type LinkStatus = "up" | "down";
export type SourceTag = "synthetic" | "topology-zoo";

/** An undirected, full-duplex link. Each direction gets its own M/M/1/K queue. */
export interface Link {
  id: string;
  source: string;
  target: string;
  /** Dimensionless routing cost c_e ≥ 0. */
  cost: number;
  /** Line rate b_e in Mbps, > 0 when the link is up. */
  bandwidthMbps: number;
  /** Verified fiber distance d_e in km. When absent, a labeled synthetic propagation delay is used. */
  distanceKm?: number;
  /** System capacity K_e ≥ 1 (packets), including the one in service. */
  bufferCapacity: number;
  status: LinkStatus;
  sourceTag: SourceTag;
}

/** A Poisson traffic demand. */
export interface Flow {
  id: string;
  source: string;
  destination: string;
  /** Mean arrival rate λ in packets/s. */
  ratePps: number;
  startSec: number;
  endSec: number;
}

export type EventType = "surge" | "link_cut" | "link_recover" | "weight_change";

/**
 * A timed scenario event.
 * - surge: target = flow id, value = new rate (pps)
 * - link_cut / link_recover: target = link id
 * - weight_change: target = link id, value = new cost
 */
export interface ScenarioEvent {
  scenario: string;
  time: number;
  type: EventType;
  target: string;
  value?: number;
  seed: number;
}

export interface Topology {
  id: string;
  name: string;
  description: string;
  provenance: SourceTag;
  /** Human-readable provenance + list of synthetic assumptions, shown in the UI. */
  provenanceNotes: string[];
  /** Propagation delay (ms) applied to links without a verified distanceKm. Labeled synthetic. */
  syntheticPropagationMs: number;
  nodes: RouterNode[];
  links: Link[];
}

export interface Scenario {
  id: string;
  name: string;
  topologyId: string;
  description: string;
  durationSec: number;
  defaultSeed: number;
  defaultSource: string;
  defaultDestination: string;
  flows: Flow[];
  events: ScenarioEvent[];
  /** Optional 4-stage causal narrative: [label, representative time (s)]. */
  narrative?: NarrativeStage[];
}

export interface NarrativeStage {
  title: string;
  time: number;
  caption: string;
}

export type Algorithm = "dijkstra" | "bellman-ford" | "adaptive";

export const ALGORITHMS: Algorithm[] = ["dijkstra", "bellman-ford", "adaptive"];

export const ALGORITHM_LABELS: Record<Algorithm, string> = {
  dijkstra: "Dijkstra (link-state)",
  "bellman-ford": "Bellman-Ford (distance-vector)",
  adaptive: "Adaptive congestion heuristic (experimental)",
};
