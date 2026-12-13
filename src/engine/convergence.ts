/**
 * Modeled control-plane convergence, measured in synchronous ROUNDS and
 * MESSAGES only. No protocol timers and no wall-clock milliseconds are invented.
 *
 * - Link-state (Dijkstra, Adaptive): each router adjacent to a change floods an
 *   LSA. A router recomputes SPF in the round the first LSA reaches it.
 * - Distance-vector (Bellman-Ford): synchronous DV exchange starting from the
 *   stale pre-change tables. No split horizon or poisoned reverse is modeled,
 *   so count-to-infinity can occur. "Infinity" is capped at Σc_e + 1.
 */
import type { Algorithm } from "../types/model";
import { canonicalTree, degree, dijkstra, type RoutingGraph } from "./routing";

export interface ConvergenceRound {
  round: number;
  messages: number;
  /** Routers that sent this round (LSA forwarders or DV advertisers). */
  senders: string[];
  /** Next hop of every router toward the tracked destination after this round. */
  nextHop: Record<string, string | null>;
}

export interface ConvergenceTrace {
  model: "link-state" | "distance-vector";
  rounds: number;
  messages: number;
  perRound: ConvergenceRound[];
  /** DV only: hit the round cap or counted up to the ∞ cap. */
  countToInfinity: boolean;
}

/* ------------------------- Link-state flooding -------------------------- */

export interface FloodResult {
  rounds: number;
  messages: number;
  /** Round in which each router first learned of the change (originators: 0; never: Infinity). */
  receivedRound: Record<string, number>;
  sendersByRound: string[][];
  messagesByRound: number[];
}

export function floodLSA(g: RoutingGraph, originators: string[]): FloodResult {
  const receivedRound: Record<string, number> = {};
  for (const v of g.nodes) receivedRound[v] = Infinity;
  const sendersByRound: string[][] = [];
  const messagesByRound: number[] = [];
  let messages = 0;
  let rounds = 0;
  for (const origin of [...new Set(originators)].sort()) {
    if (!g.adj.has(origin)) continue;
    const seen = new Map<string, string | null>([[origin, null]]); // node -> received-from
    receivedRound[origin] = 0;
    let frontier: string[] = [origin];
    let r = 0;
    while (frontier.length) {
      r++;
      const next: string[] = [];
      for (const u of frontier) {
        const from = seen.get(u) ?? null;
        for (const e of g.adj.get(u) ?? []) {
          if (e.to === from) continue; // never send back on the receiving interface
          messages++;
          messagesByRound[r - 1] = (messagesByRound[r - 1] ?? 0) + 1;
          if (!seen.has(e.to)) {
            seen.set(e.to, u);
            next.push(e.to);
            receivedRound[e.to] = Math.min(receivedRound[e.to], r);
          }
        }
      }
      (sendersByRound[r - 1] ??= []).push(...frontier);
      rounds = Math.max(rounds, r);
      frontier = next.sort();
    }
  }
  return {
    rounds,
    messages,
    receivedRound,
    sendersByRound: Array.from({ length: rounds }, (_, i) => [...new Set(sendersByRound[i] ?? [])].sort()),
    messagesByRound: Array.from({ length: rounds }, (_, i) => messagesByRound[i] ?? 0),
  };
}

function nextHopsToward(g: RoutingGraph, dest: string): Record<string, string | null> {
  return dijkstra(g, dest).tree.parent;
}

export function linkStateConvergence(before: RoutingGraph | null, after: RoutingGraph, originators: string[], trackDest: string): ConvergenceTrace {
  const flood = floodLSA(after, originators);
  const old = before ? nextHopsToward(before, trackDest) : Object.fromEntries(after.nodes.map((v) => [v, null]));
  const neu = nextHopsToward(after, trackDest);
  const perRound: ConvergenceRound[] = [];
  for (let r = 0; r <= flood.rounds; r++) {
    const nextHop: Record<string, string | null> = {};
    for (const v of after.nodes) nextHop[v] = flood.receivedRound[v] <= r ? neu[v] : old[v] ?? null;
    perRound.push({
      round: r,
      messages: r > 0 ? flood.messagesByRound[r - 1] : 0,
      senders: r > 0 ? flood.sendersByRound[r - 1] : [],
      nextHop,
    });
  }
  return { model: "link-state", rounds: flood.rounds, messages: flood.messages, perRound, countToInfinity: false };
}

/** Cold start: every router floods its own LSA once. */
export function linkStateColdStart(g: RoutingGraph): { rounds: number; messages: number } {
  let rounds = 0;
  let messages = 0;
  for (const v of g.nodes) {
    const f = floodLSA(g, [v]);
    rounds = Math.max(rounds, f.rounds);
    messages += f.messages;
  }
  return { rounds, messages };
}

/* --------------------------- Distance vector ---------------------------- */

export type DVTable = Record<string, Record<string, number>>;

export interface DVResult {
  table: DVTable;
  trace: ConvergenceTrace;
}

function dvRecompute(g: RoutingGraph, advertised: DVTable, cap: number): { table: DVTable; nextHop: Record<string, Record<string, string | null>> } {
  const table: DVTable = {};
  const nextHop: Record<string, Record<string, string | null>> = {};
  for (const v of g.nodes) {
    table[v] = {};
    nextHop[v] = {};
    for (const d of g.nodes) {
      if (d === v) {
        table[v][d] = 0;
        nextHop[v][d] = null;
        continue;
      }
      let best = Infinity;
      let hop: string | null = null;
      for (const e of g.adj.get(v) ?? []) {
        const c = (advertised[e.to]?.[d] ?? Infinity) + e.w;
        if (c < best || (c === best && hop !== null && e.to < hop)) {
          best = c;
          hop = e.to;
        }
      }
      if (best >= cap) {
        best = Infinity;
        hop = null;
      }
      table[v][d] = best;
      nextHop[v][d] = hop;
    }
  }
  return { table, nextHop };
}

const tablesEqual = (a: Record<string, number>, b: Record<string, number>) =>
  Object.keys(a).every((k) => a[k] === b[k]);

/**
 * Run synchronous distance-vector exchange to quiescence.
 * @param start  Previous converged tables (null = cold start: each router knows only itself).
 * @param forced Routers that must advertise in round 1 (endpoints of the changed link; all on cold start).
 */
export function distanceVectorConvergence(g: RoutingGraph, start: DVTable | null, forced: string[], trackDest: string, maxRounds = 1000): DVResult {
  const linkSum = g.nodes.reduce((acc, v) => acc + (g.adj.get(v) ?? []).reduce((s, e) => s + e.w, 0), 0) / 2;
  const cap = linkSum + 1;
  let advertised: DVTable;
  let table: DVTable;
  if (start) {
    advertised = structuredClone(start);
    table = structuredClone(start);
  } else {
    advertised = Object.fromEntries(g.nodes.map((v) => [v, {}]));
    table = Object.fromEntries(g.nodes.map((v) => [v, Object.fromEntries(g.nodes.map((d) => [d, d === v ? 0 : Infinity]))]));
  }
  // Round 0: routers adjacent to the change detect it and recompute locally.
  let rec = dvRecompute(g, advertised, cap);
  const changed0 = g.nodes.filter((v) => !table[v] || !tablesEqual(rec.table[v], table[v]));
  table = rec.table;
  const perRound: ConvergenceRound[] = [{ round: 0, messages: 0, senders: [], nextHop: Object.fromEntries(g.nodes.map((v) => [v, rec.nextHop[v][trackDest] ?? null])) }];
  let senders = [...new Set([...changed0, ...forced.filter((v) => g.adj.has(v))])].sort();
  let messages = 0;
  let round = 0;
  let countToInfinity = false;
  while (senders.length) {
    round++;
    if (round > maxRounds) {
      countToInfinity = true;
      break;
    }
    const sent = senders.reduce((acc, v) => acc + degree(g, v), 0);
    messages += sent;
    for (const v of senders) advertised[v] = { ...table[v] };
    rec = dvRecompute(g, advertised, cap);
    const changed = g.nodes.filter((v) => !tablesEqual(rec.table[v], table[v]));
    table = rec.table;
    perRound.push({ round, messages: sent, senders, nextHop: Object.fromEntries(g.nodes.map((v) => [v, rec.nextHop[v][trackDest] ?? null])) });
    senders = changed;
  }
  // Fresh Bellman-Ford needs at most |V| rounds; needing more means stale routes were counting upward.
  countToInfinity = countToInfinity || round > g.nodes.length;
  return { table, trace: { model: "distance-vector", rounds: round, messages, perRound, countToInfinity } };
}

/* ------------------------------ Dispatch -------------------------------- */

export interface ControlCost {
  rounds: number;
  messages: number;
}

/** Converged DV tables for a graph (used as stale start state for the next change). */
export function convergedDVTable(g: RoutingGraph): DVTable {
  const t: DVTable = {};
  for (const v of g.nodes) t[v] = { ...dijkstra(g, v).tree.dist };
  return t;
}

/** Control-plane cost of reacting to a change, per algorithm family. */
export function modeledConvergence(algo: Algorithm, before: RoutingGraph | null, after: RoutingGraph, changedEndpoints: string[], trackDest: string): ConvergenceTrace {
  if (algo === "bellman-ford") {
    if (!before) return distanceVectorConvergence(after, null, after.nodes, trackDest).trace;
    return distanceVectorConvergence(after, convergedDVTable(before), changedEndpoints, trackDest).trace;
  }
  if (!before) {
    const cs = linkStateColdStart(after);
    const nh = canonicalTree(after, trackDest, dijkstra(after, trackDest).tree.dist).parent;
    return { model: "link-state", rounds: cs.rounds, messages: cs.messages, perRound: [{ round: cs.rounds, messages: cs.messages, senders: after.nodes, nextHop: nh }], countToInfinity: false };
  }
  return linkStateConvergence(before, after, changedEndpoints, trackDest);
}
