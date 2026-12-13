/**
 * Pure routing engine: Dijkstra, Bellman-Ford and k-cheapest candidate paths
 * over the undirected graph G_t = (V, E_t) of links that are currently up.
 *
 * Tie-breaking is deterministic everywhere. Among equal-cost routes the one
 * with fewer hops wins, then the lexicographically smaller predecessor.
 * Both algorithms derive their shortest-path tree from the final distances
 * with the same canonical rule, so their trees match whenever the distances do.
 */
import type { Link } from "../types/model";
import { EventHeap, type HeapItem } from "./heap";

export interface Adjacent {
  to: string;
  linkId: string;
  w: number;
}

export interface RoutingGraph {
  nodes: string[];
  adj: Map<string, Adjacent[]>;
}

const EPS = 1e-9;
const tight = (a: number, b: number) =>
  Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b)) : a === b;

/**
 * Build G_t from links that are up. `weights` (by link id) replace c_e when present.
 * Links that are down (or have zero capacity) are removed from E_t.
 */
export function buildGraph(nodeIds: string[], links: Link[], weights?: Record<string, number>): RoutingGraph {
  const nodes = [...nodeIds].sort();
  const adj = new Map<string, Adjacent[]>(nodes.map((n) => [n, []]));
  for (const l of links) {
    if (l.status !== "up" || !(l.bandwidthMbps > 0)) continue;
    const w = weights?.[l.id] ?? l.cost;
    adj.get(l.source)?.push({ to: l.target, linkId: l.id, w });
    adj.get(l.target)?.push({ to: l.source, linkId: l.id, w });
  }
  for (const list of adj.values()) list.sort((x, y) => (x.to < y.to ? -1 : x.to > y.to ? 1 : 0));
  return { nodes, adj };
}

export function degree(g: RoutingGraph, v: string): number {
  return g.adj.get(v)?.length ?? 0;
}

export interface ShortestPathTree {
  root: string;
  /** Distance from root; Infinity = unreachable. */
  dist: Record<string, number>;
  /** Parent toward the root; null for root and unreachable nodes. */
  parent: Record<string, string | null>;
  /** Link id used to reach parent. */
  parentLink: Record<string, string | null>;
  hops: Record<string, number>;
}

/** Canonical SPT from final distances: BFS over tight edges, level by level, ids ascending. */
export function canonicalTree(g: RoutingGraph, root: string, dist: Record<string, number>): ShortestPathTree {
  const parent: Record<string, string | null> = {};
  const parentLink: Record<string, string | null> = {};
  const hops: Record<string, number> = {};
  for (const v of g.nodes) {
    parent[v] = null;
    parentLink[v] = null;
    hops[v] = Infinity;
  }
  if (!g.adj.has(root)) return { root, dist, parent, parentLink, hops };
  hops[root] = 0;
  let level = [root];
  while (level.length) {
    const next: string[] = [];
    for (const u of level) {
      for (const e of g.adj.get(u) ?? []) {
        const v = e.to;
        if (hops[v] !== Infinity) continue;
        if (Number.isFinite(dist[v]) && tight(dist[u] + e.w, dist[v])) {
          hops[v] = hops[u] + 1;
          parent[v] = u;
          parentLink[v] = e.linkId;
          next.push(v);
        }
      }
    }
    level = next.sort();
  }
  return { root, dist, parent, parentLink, hops };
}

/** Node sequence from v up to the tree root (inclusive), or null if unreachable. */
export function pathToRoot(tree: ShortestPathTree, v: string): string[] | null {
  if (!Number.isFinite(tree.dist[v])) return null;
  const path = [v];
  let cur = v;
  while (cur !== tree.root) {
    const p = tree.parent[cur];
    if (p === null || p === undefined) return null;
    path.push(p);
    cur = p;
    if (path.length > Object.keys(tree.parent).length + 1) return null; // defensive: corrupt tree
  }
  return path;
}

/** Path root → v, or null if unreachable. */
export function pathFromRoot(tree: ShortestPathTree, v: string): string[] | null {
  const p = pathToRoot(tree, v);
  return p ? p.reverse() : null;
}

/* ---------------------------- Dijkstra ---------------------------- */

export interface Relaxation {
  from: string;
  to: string;
  linkId: string;
  candidate: number;
  previous: number;
  improved: boolean;
}

export interface DijkstraStep {
  index: number;
  settled: string;
  settledDist: number;
  relaxations: Relaxation[];
  /** Tentative distances after this step (Infinity = not yet reached). */
  dist: Record<string, number>;
  settledSet: string[];
}

export interface DijkstraResult {
  tree: ShortestPathTree;
  steps: DijkstraStep[];
}

export function dijkstra(g: RoutingGraph, source: string): DijkstraResult {
  const dist: Record<string, number> = {};
  for (const v of g.nodes) dist[v] = Infinity;
  const steps: DijkstraStep[] = [];
  if (!g.adj.has(source)) return { tree: canonicalTree(g, source, dist), steps };
  dist[source] = 0;
  const settled = new Set<string>();
  for (;;) {
    let u: string | null = null;
    for (const v of g.nodes) {
      if (settled.has(v) || !Number.isFinite(dist[v])) continue;
      if (u === null || dist[v] < dist[u] || (dist[v] === dist[u] && v < u)) u = v;
    }
    if (u === null) break;
    settled.add(u);
    const relaxations: Relaxation[] = [];
    for (const e of g.adj.get(u) ?? []) {
      if (settled.has(e.to)) continue;
      const candidate = dist[u] + e.w;
      const previous = dist[e.to];
      const improved = candidate < previous && !tight(candidate, previous);
      if (improved) dist[e.to] = candidate;
      relaxations.push({ from: u, to: e.to, linkId: e.linkId, candidate, previous, improved });
    }
    steps.push({
      index: steps.length + 1,
      settled: u,
      settledDist: dist[u],
      relaxations,
      dist: { ...dist },
      settledSet: [...settled],
    });
  }
  return { tree: canonicalTree(g, source, dist), steps };
}

/* -------------------------- Bellman-Ford -------------------------- */

export interface BellmanFordRound {
  round: number;
  /** Distances after this synchronous round. */
  dist: Record<string, number>;
  /** Routers whose distance improved this round (they advertise next round). */
  updated: string[];
  /** Modeled distance-vector messages sent this round (one per neighbor of each advertiser). */
  messages: number;
}

export interface BellmanFordResult {
  tree: ShortestPathTree;
  rounds: BellmanFordRound[];
  totalMessages: number;
}

/**
 * Synchronous (Jacobi) Bellman-Ford. Each round, every router that changed in
 * the previous round advertises its distance to all neighbors (deg messages),
 * then every router relaxes using its neighbors' previous-round values.
 * Terminates after the first round with no updates (≤ |V| rounds).
 */
export function bellmanFord(g: RoutingGraph, source: string): BellmanFordResult {
  let dist: Record<string, number> = {};
  for (const v of g.nodes) dist[v] = Infinity;
  const rounds: BellmanFordRound[] = [];
  if (!g.adj.has(source)) return { tree: canonicalTree(g, source, dist), rounds, totalMessages: 0 };
  dist[source] = 0;
  let advertisers = [source];
  let total = 0;
  for (let round = 1; advertisers.length > 0 && round <= g.nodes.length + 1; round++) {
    const messages = advertisers.reduce((acc, v) => acc + degree(g, v), 0);
    total += messages;
    const adv = new Set(advertisers);
    const next = { ...dist };
    const updated: string[] = [];
    for (const v of g.nodes) {
      for (const e of g.adj.get(v) ?? []) {
        if (!adv.has(e.to)) continue; // only freshly advertised vectors carry news
        const candidate = dist[e.to] + e.w;
        if (candidate < next[v] && !tight(candidate, next[v])) next[v] = candidate;
      }
      if (next[v] < dist[v]) updated.push(v);
    }
    dist = next;
    rounds.push({ round, dist: { ...dist }, updated, messages });
    advertisers = updated;
  }
  return { tree: canonicalTree(g, source, dist), rounds, totalMessages: total };
}

/* ------------------------ Forwarding tables ----------------------- */

export type RoutingAlgo = "dijkstra" | "bellman-ford";

/**
 * Destination-rooted trees for every destination: nextHop(v, d) = tree_d.parent[v].
 * Hop-by-hop forwarding on destination-rooted trees is loop-free.
 */
export function allDestinationTrees(g: RoutingGraph, algo: RoutingAlgo): Record<string, ShortestPathTree> {
  const out: Record<string, ShortestPathTree> = {};
  for (const d of g.nodes) out[d] = algo === "dijkstra" ? dijkstra(g, d).tree : bellmanFord(g, d).tree;
  return out;
}

export interface RouteSummary {
  reachable: boolean;
  path: string[] | null;
  links: string[];
  /** Infinity when unreachable; format with formatCost → "N/A". */
  cost: number;
  hops: number | null;
}

export function routeFromTrees(trees: Record<string, ShortestPathTree>, source: string, destination: string): RouteSummary {
  const tree = trees[destination];
  const path = tree ? pathToRoot(tree, source) : null;
  if (!tree || !path) return { reachable: false, path: null, links: [], cost: Infinity, hops: null };
  const links: string[] = [];
  for (let i = 0; i < path.length - 1; i++) links.push(tree.parentLink[path[i]]!);
  return { reachable: true, path, links, cost: tree.dist[source], hops: path.length - 1 };
}

/** Single (source, destination) shortest route by the chosen algorithm. */
export function shortestRoute(g: RoutingGraph, source: string, destination: string, algo: RoutingAlgo = "dijkstra"): RouteSummary {
  const tree = algo === "dijkstra" ? dijkstra(g, destination).tree : bellmanFord(g, destination).tree;
  return routeFromTrees({ [destination]: tree }, source, destination);
}

/* ------------------------ Candidate paths ------------------------- */

export interface CandidatePath {
  path: string[];
  links: string[];
  cost: number;
  hops: number;
}

/**
 * The k cheapest loop-free paths in ascending (cost, hops, lexicographic)
 * order, found by best-first search over partial paths.
 */
export function kCheapestPaths(g: RoutingGraph, source: string, destination: string, k = 6, expansionCap = 200_000): CandidatePath[] {
  type Partial = HeapItem & { path: string[]; links: string[] };
  const out: CandidatePath[] = [];
  if (!g.adj.has(source) || !g.adj.has(destination) || source === destination) return out;
  const frontier = new EventHeap<Partial>();
  let seq = 0;
  frontier.push({ t: 0, p: 0, s: seq++, path: [source], links: [] });
  let expansions = 0;
  // Collect a few extra so exact (cost, hops, lexicographic) ties at the k-th rank are ordered correctly.
  while (frontier.size && out.length < k + 4 && expansions < expansionCap) {
    const cur = frontier.pop()!;
    const last = cur.path[cur.path.length - 1];
    if (last === destination) {
      out.push({ path: cur.path, links: cur.links, cost: cur.t, hops: cur.path.length - 1 });
      continue;
    }
    for (const e of g.adj.get(last) ?? []) {
      if (cur.path.includes(e.to)) continue;
      expansions++;
      frontier.push({ t: cur.t + e.w, p: cur.path.length, s: seq++, path: [...cur.path, e.to], links: [...cur.links, e.linkId] });
    }
  }
  out.sort((a, b) => a.cost - b.cost || a.hops - b.hops || (a.path.join(">") < b.path.join(">") ? -1 : 1));
  return out.slice(0, k);
}

/** Format a routing cost: finite → number, otherwise "N/A" (never 0). */
export function formatCost(cost: number, digits = 0): string {
  return Number.isFinite(cost) ? cost.toFixed(digits) : "N/A";
}
