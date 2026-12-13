import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { actions, useApp, useSim } from "../../state/hooks";
import { INK, SERIES, STATUS } from "../../viz/palette";
import { Panel } from "../ui";

const MARK: Record<string, string> = { surge: STATUS.warning, link_cut: STATUS.critical, link_recover: STATUS.good, weight_change: INK.secondary };

const tooltipStyle = { backgroundColor: "#0f1922", border: "1px solid #2b3a46", borderRadius: 6, color: INK.primary, fontSize: 12 };

export function View07Timelines() {
  const { run, scenario, bin, t } = useSim();
  const source = useApp((s) => s.source);
  const destination = useApp((s) => s.destination);
  const a = actions();
  const matching = run.flows.findIndex((f) => f.source === source && f.destination === destination);
  const [scopeSel, setScope] = useState<number | null>(null);
  const scope = scopeSel ?? matching; // -1 = all flows

  const data = useMemo(() => {
    const rows = [];
    for (let b = 0; b < run.nBins; b++) {
      const shown = b <= bin;
      const p50 = scope < 0 ? run.series.p50[b] : run.series.perFlowP50[scope][b];
      const p95 = scope < 0 ? run.series.p95[b] : run.series.perFlowP95[scope][b];
      const thr = scope < 0 ? run.series.throughputMbps[b] : run.series.perFlowThroughputMbps[scope][b];
      rows.push({ t: (b + 1) * run.binSec, p50: shown ? p50 : null, p95: shown ? p95 : null, thr: shown ? thr : null });
    }
    return rows;
  }, [run, bin, scope]);

  const onClick = (e: unknown) => {
    const ev = e as { activeLabel?: string | number; activeTooltipIndex?: number | string } | null;
    const idx = ev?.activeTooltipIndex !== undefined ? Number(ev.activeTooltipIndex) : NaN;
    const time = Number.isFinite(idx) ? data[idx]?.t : Number(ev?.activeLabel);
    if (Number.isFinite(time)) a.setTime(time);
  };

  const markers = run.markers.filter((m) => m.type !== "adaptive");
  const xAxis = (
    <XAxis dataKey="t" type="number" domain={[0, scenario.durationSec]} tickCount={7} stroke={INK.axis} tick={{ fill: INK.secondary, fontSize: 11 }}
      label={{ value: "simulation time (s)", position: "insideBottom", offset: -2, fill: INK.secondary, fontSize: 11 }} />
  );
  const refs = (
    <>
      {markers.map((m, i) => (
        <ReferenceLine key={i} x={m.time} stroke={MARK[m.type] ?? INK.secondary} strokeDasharray="4 3" ifOverflow="extendDomain"
          label={{ value: m.type === "surge" ? "surge" : m.type === "link_cut" ? "cut" : m.type === "link_recover" ? "recover" : "Δw", position: "insideTopRight", fill: INK.secondary, fontSize: 10 }} />
      ))}
      <ReferenceLine x={t} stroke={INK.primary} strokeWidth={1.5} label={{ value: `now ${t.toFixed(1)} s`, position: "insideBottomRight", fill: INK.primary, fontSize: 10 }} />
    </>
  );

  const hasAny = data.some((d) => d.p50 !== null);

  return (
    <Panel
      id="view-07"
      view="07"
      title="Latency & throughput timelines"
      subtitle={<>Per 0.5 s interval. P50/P95 are computed from delivered-packet samples in each interval (never averaged). Click a chart to scrub. Gaps = no deliveries (N/A).</>}
      units={["x: s", "latency: ms", "throughput: Mbps"]}
      badges={
        <label className="ctl ctl-inline">
          <span>Scope</span>
          <select value={scope} onChange={(e) => setScope(Number(e.target.value))} aria-label="Flow scope">
            <option value={-1}>All flows</option>
            {run.flows.map((f, i) => <option key={f.id} value={i}>{f.id}: {f.source}→{f.destination}</option>)}
          </select>
        </label>
      }
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <figure className="m-0">
          <figcaption className="chart-cap">
            End-to-end delivered latency (ms) ·
            <span className="key"><i style={{ background: SERIES[0] }} /> P50</span>
            <span className="key"><i style={{ background: SERIES[1] }} className="key-dash" /> P95</span>
          </figcaption>
          <div className="h-[230px]" aria-label="Latency timeline chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 14, right: 12, bottom: 14, left: 4 }} onClick={onClick}>
                <CartesianGrid stroke={INK.grid} vertical={false} />
                {xAxis}
                <YAxis domain={[0, "auto"]} stroke={INK.axis} tick={{ fill: INK.secondary, fontSize: 11 }} width={46}
                  label={{ value: "ms", angle: -90, position: "insideLeft", fill: INK.secondary, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `t = ${Number(v).toFixed(1)} s`} formatter={(v, n) => [v === null || v === undefined ? "N/A" : `${Number(v).toFixed(1)} ms`, n]} />
                {refs}
                <Line type="linear" dataKey="p50" name="P50" stroke={SERIES[0]} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
                <Line type="linear" dataKey="p95" name="P95" stroke={SERIES[1]} strokeWidth={2} strokeDasharray="6 3" dot={false} isAnimationActive={false} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </figure>
        <figure className="m-0">
          <figcaption className="chart-cap">
            Delivered throughput (Mbps, 1500 B packets) · <span className="key"><i style={{ background: SERIES[2] }} /> throughput</span>
          </figcaption>
          <div className="h-[230px]" aria-label="Throughput timeline chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 14, right: 12, bottom: 14, left: 4 }} onClick={onClick}>
                <CartesianGrid stroke={INK.grid} vertical={false} />
                {xAxis}
                <YAxis domain={[0, "auto"]} stroke={INK.axis} tick={{ fill: INK.secondary, fontSize: 11 }} width={46}
                  label={{ value: "Mbps", angle: -90, position: "insideLeft", fill: INK.secondary, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `t = ${Number(v).toFixed(1)} s`} formatter={(v) => [v === null || v === undefined ? "N/A" : `${Number(v).toFixed(2)} Mbps`, "throughput"]} />
                {refs}
                <Line type="linear" dataKey="thr" name="throughput" stroke={SERIES[2]} strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </figure>
      </div>
      {!hasAny && <p className="empty-note">No deliveries yet at t = {t.toFixed(1)} s. Latency is N/A until a packet is delivered.</p>}
    </Panel>
  );
}
