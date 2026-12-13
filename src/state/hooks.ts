/** React bindings: the single app store plus derived, memoized simulation data. */
import { useMemo } from "react";
import { useStore } from "zustand";
import { getScenario, getTopology } from "../data/presets";
import { completedBin, epochAt, type RunResult } from "../engine/simulator";
import type { Algorithm } from "../types/model";
import { getRun } from "./runs";
import { createAppStore, type AppState } from "./store";

export const appStore = createAppStore();

export function useApp<T>(selector: (s: AppState) => T): T {
  return useStore(appStore, selector);
}

export const actions = () => appStore.getState();

/** Trailing window (s) used for "current" rates: ρ, served pps, residence time. */
export const WINDOW_SEC = 2;

export function useRunFor(algorithm: Algorithm): RunResult {
  const topologyId = useApp((s) => s.topology);
  const scenarioId = useApp((s) => s.scenario);
  const seed = useApp((s) => s.seed);
  const costOverrides = useApp((s) => s.costOverrides);
  return useMemo(
    () => getRun({ topologyId, scenarioId, algorithm, seed, costOverrides }),
    [topologyId, scenarioId, algorithm, seed, costOverrides],
  );
}

/** Everything a view needs about "now". */
export function useSim() {
  const algorithm = useApp((s) => s.algorithm);
  const run = useRunFor(algorithm);
  const t = useApp((s) => s.simulationTime);
  const topology = getTopology(run.topologyId);
  const scenario = getScenario(run.scenarioId);
  const bin = completedBin(run, t);
  const windowBins = Math.round(WINDOW_SEC / run.binSec);
  const epoch = epochAt(run, t);
  return { run, topology, scenario, t, bin, winLo: bin - windowBins + 1, winHi: bin, epoch, algorithm };
}
