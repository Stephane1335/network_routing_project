/**
 * Validated dark-surface palette (categorical slots pass CVD/contrast checks
 * against the panel surface #131d26). Slots are assigned in fixed order and
 * follow the entity, never its rank.
 */
import type { Algorithm } from "../types/model";

export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05"] as const;

export const ALGO_COLOR: Record<Algorithm, string> = {
  dijkstra: SERIES[0],
  "bellman-ford": SERIES[1],
  adaptive: SERIES[2],
};

/** Shapes give each algorithm a non-color identity (legend + small multiples). */
export const ALGO_SHAPE: Record<Algorithm, "circle" | "square" | "triangle"> = {
  dijkstra: "circle",
  "bellman-ford": "square",
  adaptive: "triangle",
};

export const STATUS = {
  good: "#0aac23",
  warning: "#fbb315",
  serious: "#f18a59",
  critical: "#dc3c3d",
} as const;

export const INK = {
  primary: "#e6edf2",
  secondary: "#9fb0bc",
  muted: "#7d8f9b",
  grid: "#24323d",
  axis: "#3d4d58",
  idle: "#4a5b67",
  surface: "#131d26",
} as const;

/** Sequential blue ramp (one hue, dark → light on the dark surface) for ρ ∈ [0, 1]. */
const RAMP = ["#16324d", "#1b4f8a", "#1b64be", "#2370cd", "#257de0", "#338ced", "#519ced", "#6aabf1", "#84b9f3", "#9dc8f7", "#b6d5f8", "#cce3fd"];

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Fill for an offered-utilization value. ρ > 1 is overload (critical + hatch, applied by caller). */
export function rhoColor(rho: number | null): string {
  if (rho === null || !Number.isFinite(rho)) return INK.idle;
  if (rho > 1) return STATUS.critical;
  const x = Math.max(0, Math.min(1, rho)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  return mix(RAMP[i], RAMP[i + 1], x - i);
}

/** Readable ink on top of a ρ fill. */
export function rhoInk(rho: number | null): string {
  if (rho === null || !Number.isFinite(rho)) return INK.primary;
  if (rho > 1) return "#ffffff";
  return rho > 0.5 ? "#0b1117" : "#ffffff";
}

export const RHO_RAMP_STOPS = RAMP;
