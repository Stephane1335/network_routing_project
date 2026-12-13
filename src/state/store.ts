/**
 * The single shared application store. Every view reads from it and writes
 * through its actions. It is a vanilla Zustand store with no React or DOM
 * dependency, so state transitions can be unit-tested (B5).
 */
import { createStore } from "zustand/vanilla";
import { getScenario, getTopology, scenariosFor } from "../data/presets";
import type { Algorithm } from "../types/model";

export type PlaybackState = "paused" | "playing";

/** A frozen "before" routing state for the before/after comparison (View 8). */
export interface FrozenSnapshot {
  time: number;
  algorithm: Algorithm;
  topologyId: string;
  scenarioId: string;
  linkUp: Record<string, boolean>;
  weights: Record<string, number>;
  label: string;
}

export interface AppStateData {
  topology: string;
  scenario: string;
  selectedRouter: string | null;
  /** Selected undirected link id. */
  selectedEdge: string | null;
  source: string;
  destination: string;
  algorithm: Algorithm;
  /** Simulation clock in seconds. */
  simulationTime: number;
  seed: number;
  playbackState: PlaybackState;
  /** Playback speed multiplier (simulated seconds per wall second). */
  speed: number;
  reducedMotion: boolean;
  frozenBeforeSnapshot: FrozenSnapshot | null;
  narrativeStage: number | null;
  /** Route-cost explorer overrides of c_e (by link id). */
  costOverrides: Record<string, number>;
}

export interface AppActions {
  setTopology(id: string): void;
  setScenario(id: string): void;
  selectRouter(id: string | null): void;
  selectEdge(id: string | null): void;
  setSource(id: string): void;
  setDestination(id: string): void;
  setAlgorithm(a: Algorithm): void;
  setSeed(seed: number): void;
  play(): void;
  pause(): void;
  togglePlay(): void;
  /** Advance by one step (default: one 0.5 s bin) and pause. */
  step(dtSec?: number): void;
  stepBack(dtSec?: number): void;
  /** Restart at t = 0 with scenario defaults; deterministic. */
  reset(): void;
  setSpeed(speed: number): void;
  setTime(t: number): void;
  /** Advance the clock while playing (driven by the animation loop). */
  tick(wallDtSec: number): void;
  setReducedMotion(on: boolean): void;
  freezeBefore(snapshot: FrozenSnapshot | null): void;
  goToStage(index: number | null): void;
  setCostOverride(linkId: string, cost: number | null): void;
  clearCostOverrides(): void;
}

export type AppState = AppStateData & AppActions;

export const STEP_SEC = 0.5;
export const SPEEDS = [0.25, 0.5, 1, 2, 4] as const;

export function initialStateFor(scenarioId: string, overrides: Partial<AppStateData> = {}): AppStateData {
  const s = getScenario(scenarioId);
  return {
    topology: s.topologyId,
    scenario: s.id,
    selectedRouter: null,
    selectedEdge: null,
    source: s.defaultSource,
    destination: s.defaultDestination,
    algorithm: "dijkstra",
    simulationTime: 0,
    seed: s.defaultSeed,
    playbackState: "paused",
    speed: 1,
    reducedMotion: false,
    frozenBeforeSnapshot: null,
    narrativeStage: null,
    costOverrides: {},
    ...overrides,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const snap = (t: number) => Math.round(t * 1e6) / 1e6;

export function createAppStore(initialScenario = "lab6-story", overrides: Partial<AppStateData> = {}) {
  return createStore<AppState>()((set, get) => {
    const duration = () => getScenario(get().scenario).durationSec;
    return {
      ...initialStateFor(initialScenario, overrides),

      setTopology(id) {
        getTopology(id);
        const first = scenariosFor(id)[0];
        if (!first) return;
        const { algorithm, speed, reducedMotion } = get();
        set(initialStateFor(first.id, { algorithm, speed, reducedMotion }));
      },
      setScenario(id) {
        const s = getScenario(id);
        const { algorithm, speed, reducedMotion } = get();
        set(initialStateFor(s.id, { algorithm, speed, reducedMotion }));
      },
      selectRouter: (id) => set({ selectedRouter: id }),
      selectEdge: (id) => set({ selectedEdge: id }),
      setSource(id) {
        const { destination } = get();
        set(id === destination ? { source: id, destination: get().source } : { source: id });
      },
      setDestination(id) {
        const { source } = get();
        set(id === source ? { destination: id, source: get().destination } : { destination: id });
      },
      setAlgorithm: (algorithm) => set({ algorithm }),
      setSeed: (seed) => {
        if (Number.isInteger(seed) && seed >= 0) set({ seed, simulationTime: 0, playbackState: "paused" });
      },
      play() {
        if (get().simulationTime >= duration()) set({ simulationTime: 0 });
        set({ playbackState: "playing", narrativeStage: null });
      },
      pause: () => set({ playbackState: "paused" }),
      togglePlay() {
        if (get().playbackState === "playing") get().pause();
        else get().play();
      },
      step(dt = STEP_SEC) {
        set({ playbackState: "paused", narrativeStage: null, simulationTime: snap(clamp(get().simulationTime + dt, 0, duration())) });
      },
      stepBack(dt = STEP_SEC) {
        set({ playbackState: "paused", narrativeStage: null, simulationTime: snap(clamp(get().simulationTime - dt, 0, duration())) });
      },
      reset() {
        const { scenario, algorithm, speed, reducedMotion } = get();
        set(initialStateFor(scenario, { algorithm, speed, reducedMotion }));
      },
      setSpeed: (speed) => {
        if (Number.isFinite(speed) && speed > 0) set({ speed });
      },
      setTime: (t) => {
        if (Number.isFinite(t)) set({ simulationTime: snap(clamp(t, 0, duration())), narrativeStage: null });
      },
      tick(wallDt) {
        const s = get();
        if (s.playbackState !== "playing" || !(wallDt > 0)) return;
        const t = s.simulationTime + wallDt * s.speed;
        if (t >= duration()) set({ simulationTime: duration(), playbackState: "paused" });
        else set({ simulationTime: t });
      },
      setReducedMotion: (reducedMotion) => set({ reducedMotion }),
      freezeBefore: (frozenBeforeSnapshot) => set({ frozenBeforeSnapshot }),
      goToStage(index) {
        if (index === null) return set({ narrativeStage: null });
        const stages = getScenario(get().scenario).narrative ?? [];
        const i = clamp(index, 0, stages.length - 1);
        const stage = stages[i];
        if (!stage) return;
        set({ narrativeStage: i, simulationTime: stage.time, playbackState: "paused" });
      },
      setCostOverride(linkId, cost) {
        const next = { ...get().costOverrides };
        if (cost === null || !Number.isFinite(cost) || cost < 0) delete next[linkId];
        else next[linkId] = cost;
        set({ costOverrides: next });
      },
      clearCostOverrides: () => set({ costOverrides: {} }),
    };
  });
}

export type AppStore = ReturnType<typeof createAppStore>;

/** Plain-data projection of the state (actions stripped) — used for determinism checks. */
export function dataOf(s: AppState): AppStateData {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) if (typeof v !== "function") out[k] = v;
  return out as unknown as AppStateData;
}
