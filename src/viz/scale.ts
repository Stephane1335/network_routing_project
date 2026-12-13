/** Nice linear axis: a max and evenly spaced ticks at 1/2/5 × 10^k steps, always starting at 0. */
export function niceScale(maxValue: number, targetTicks = 4): { max: number; ticks: number[] } {
  const v = maxValue > 0 && Number.isFinite(maxValue) ? maxValue : 1;
  const raw = v / targetTicks;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  const max = Math.ceil(v / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let x = 0; x <= max + step / 2; x += step) ticks.push(Number(x.toPrecision(10)));
  return { max, ticks };
}
