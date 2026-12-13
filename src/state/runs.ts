/** Memoized simulation runs: a run is a pure function of its config key. */
import { getScenario, getTopology } from "../data/presets";
import { runKey, simulate, type RunResult } from "../engine/simulator";
import type { Algorithm } from "../types/model";

const cache = new Map<string, RunResult>();
const MAX = 12;

export interface RunRequest {
  topologyId: string;
  scenarioId: string;
  algorithm: Algorithm;
  seed: number;
  costOverrides: Record<string, number>;
}

export function getRun(r: RunRequest): RunResult {
  const topology = getTopology(r.topologyId);
  const scenario = getScenario(r.scenarioId);
  const cfg = { topology, scenario, algorithm: r.algorithm, seed: r.seed, costOverrides: r.costOverrides };
  const key = runKey(cfg);
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit); // LRU refresh
    return hit;
  }
  const run = simulate(cfg);
  cache.set(key, run);
  while (cache.size > MAX) cache.delete(cache.keys().next().value as string);
  return run;
}
