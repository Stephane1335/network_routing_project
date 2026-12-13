/**
 * Queueing constants, analytical M/M/1 and M/M/1/K benchmarks, and aggregation
 * rules that keep statistics honest (ratios of sums; percentiles from samples).
 */

/** Fixed packet size simplification: 1500 bytes. */
export const PACKET_BYTES = 1500;
export const PACKET_BITS = PACKET_BYTES * 8; // 12 000 bits

/** Speed of light in fiber used for verified distances: 200 km per millisecond. */
export const FIBER_KM_PER_MS = 200;

/** Service rate μ_e = 10⁶·b_e / (8·1500) packets/s. */
export function serviceRatePps(bandwidthMbps: number): number {
  return (1e6 * bandwidthMbps) / PACKET_BITS;
}

/** Offered utilization ρ = λ/μ (may exceed 1; never clipped). μ ≤ 0 → NaN (no capacity). */
export function utilization(lambdaPps: number, muPps: number): number {
  return muPps > 0 ? lambdaPps / muPps : NaN;
}

/** Propagation delay in ms: verified distance ÷ 200 km/ms, else the labeled synthetic value. */
export function propagationMs(distanceKm: number | undefined, syntheticMs: number): { ms: number; synthetic: boolean } {
  if (distanceKm !== undefined && Number.isFinite(distanceKm)) return { ms: distanceKm / FIBER_KM_PER_MS, synthetic: false };
  return { ms: syntheticMs, synthetic: true };
}

/**
 * Infinite-buffer M/M/1 sojourn and waiting time in ms. Only defined for λ < μ:
 * returns null otherwise and NEVER divides by μ − λ ≤ 0.
 */
export function mm1Analytic(lambda: number, mu: number): { W_ms: number; Wq_ms: number; L: number } | null {
  if (!(lambda >= 0) || !(mu > 0) || lambda >= mu) return null;
  const W = 1 / (mu - lambda);
  return { W_ms: 1000 * W, Wq_ms: 1000 * (W - 1 / mu), L: lambda * W };
}

/** M/M/1/K stationary blocking probability (valid for any ρ, including ρ ≥ 1). */
export function mm1kBlocking(lambda: number, mu: number, K: number): number {
  const rho = lambda / mu;
  if (lambda === 0) return 0;
  if (Math.abs(rho - 1) < 1e-12) return 1 / (K + 1);
  // Stable form for large ρ^K: P_K = (1-ρ)ρ^K / (1-ρ^{K+1}).
  if (rho > 1) {
    const inv = 1 / rho;
    return ((rho - 1) / rho) / (1 - Math.pow(inv, K + 1));
  }
  return ((1 - rho) * Math.pow(rho, K)) / (1 - Math.pow(rho, K + 1));
}

/** Loss ratio = Σdropped / Σattempted. Attempted = 0 → null (display "N/A", never 0%). */
export function lossRatio(dropped: number, attempted: number): number | null {
  return attempted > 0 ? dropped / attempted : null;
}

/** Nearest-rank percentile of an ascending-sorted sample. Empty → null. */
export function percentileSorted(sorted: ArrayLike<number>, p: number): number | null {
  const n = sorted.length;
  if (n === 0) return null;
  const rank = Math.min(n, Math.max(1, Math.ceil(p * n)));
  return sorted[rank - 1];
}

/** Percentile from raw (unsorted) delivered-packet samples. */
export function percentile(samples: ArrayLike<number>, p: number): number | null {
  const s = Float64Array.from(samples as ArrayLike<number>).sort();
  return percentileSorted(s, p);
}

/* ------------------------------ Formatting ------------------------------ */

export const fmtNA = (v: number | null | undefined, digits = 1, unit = ""): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "N/A" : `${v.toFixed(digits)}${unit}`;

export const fmtPct = (ratio: number | null | undefined, digits = 1): string =>
  ratio === null || ratio === undefined || !Number.isFinite(ratio) ? "N/A" : `${(ratio * 100).toFixed(digits)}%`;
