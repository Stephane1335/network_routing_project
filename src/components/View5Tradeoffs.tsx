import { useMemo } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { GitCompareArrows } from "lucide-react";
import type { SimulationHistoryFrame } from "../hooks/useNetworkSimulation";

interface View5TradeoffsProps {
  timeline: SimulationHistoryFrame[];
}

const chartTooltipStyle = {
  backgroundColor: "#111b24",
  border: "1px solid rgba(255,255,255,.1)",
  borderRadius: "6px",
  color: "#d7e0e7",
  fontSize: "11px",
};

export function View5Tradeoffs({ timeline }: View5TradeoffsProps) {
  const data = useMemo(
    () =>
      timeline.map((frame) => ({
        time: frame.timeStep,
        minHopLatency: frame.comparison.minHopCumulativeLatency,
        dynamicLatency: frame.comparison.dynamicCumulativeLatency,
        minHopLoss: frame.comparison.minHopCumulativeLoss,
        dynamicLoss: frame.comparison.dynamicCumulativeLoss,
      })),
    [timeline],
  );
  const latest = timeline[timeline.length - 1];

  return (
    <section className="panel mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div className="flex items-center gap-2">
          <div className="section-icon section-icon-blue"><GitCompareArrows size={15} /></div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">View 5 · Routing tradeoffs</h2>
            <p className="mt-1 text-[10px] text-slate-500">Compare min-hop and queue-aware minimum-latency routing on the same recorded topology.</p>
          </div>
        </div>
        {latest && <span className="font-mono text-[9px] text-slate-600">LIVE AT T+{String(latest.timeStep).padStart(4, "0")}</span>}
      </div>

      <div className="grid border-b border-white/[0.05] md:grid-cols-2">
        <article className="border-b border-white/[0.05] p-5 md:border-b-0 md:border-r">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-200">Min-Hop Count</h3>
              <p className="mt-1 text-[10px] text-slate-500">All available links weighted equally</p>
            </div>
            <span className="rounded border border-blue-300/15 bg-blue-300/[0.05] px-2 py-1 font-mono text-[9px] text-blue-200">FEWEST HOPS</span>
          </div>
          <p className="mb-2 text-[9px] uppercase tracking-wider text-slate-600">Cumulative latency · packet-ms</p>
          <div className="h-[180px] w-full">
            {data.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 9, bottom: 0, left: -17 }}>
                  <CartesianGrid stroke="#26343d" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="time" tick={{ fill: "#64737d", fontSize: 9 }} tickLine={false} axisLine={{ stroke: "#34414a" }} />
                  <YAxis tick={{ fill: "#64737d", fontSize: 9 }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [`${Number(value).toFixed(2)} packet-ms`, "Cumulative latency"]} labelFormatter={(label) => `Time step ${label}`} />
                  <Line type="monotone" dataKey="minHopLatency" name="Min-hop" stroke="#82aaff" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : <ChartEmpty />}
          </div>
          <p className="mb-2 mt-4 text-[9px] uppercase tracking-wider text-slate-600">Cumulative projected packet loss</p>
          <div className="h-[150px] w-full">
            {data.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 9, bottom: 0, left: -17 }}>
                  <CartesianGrid stroke="#26343d" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="time" tick={{ fill: "#64737d", fontSize: 9 }} tickLine={false} axisLine={{ stroke: "#34414a" }} />
                  <YAxis tick={{ fill: "#64737d", fontSize: 9 }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [`${Number(value).toFixed(3)} packets`, "Projected drops"]} labelFormatter={(label) => `Time step ${label}`} />
                  <Line type="monotone" dataKey="minHopLoss" name="Min-hop" stroke="#82aaff" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : <ChartEmpty />}
          </div>
        </article>

        <article className="p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-200">Min-Latency · Dynamic Cost</h3>
              <p className="mt-1 text-[10px] text-slate-500">Link cost adapts to current queue saturation</p>
            </div>
            <span className="rounded border border-mint/15 bg-mint/[0.05] px-2 py-1 font-mono text-[9px] text-mint">QUEUE-AWARE</span>
          </div>
          <p className="mb-2 text-[9px] uppercase tracking-wider text-slate-600">Cumulative latency · packet-ms</p>
          <div className="h-[180px] w-full">
            {data.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 9, bottom: 0, left: -17 }}>
                  <CartesianGrid stroke="#26343d" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="time" tick={{ fill: "#64737d", fontSize: 9 }} tickLine={false} axisLine={{ stroke: "#34414a" }} />
                  <YAxis tick={{ fill: "#64737d", fontSize: 9 }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [`${Number(value).toFixed(2)} packet-ms`, "Cumulative latency"]} labelFormatter={(label) => `Time step ${label}`} />
                  <Line type="monotone" dataKey="dynamicLatency" name="Dynamic cost" stroke="#70e1b6" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : <ChartEmpty />}
          </div>
          <p className="mb-2 mt-4 text-[9px] uppercase tracking-wider text-slate-600">Cumulative projected packet loss</p>
          <div className="h-[150px] w-full">
            {data.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 9, bottom: 0, left: -17 }}>
                  <CartesianGrid stroke="#26343d" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="time" tick={{ fill: "#64737d", fontSize: 9 }} tickLine={false} axisLine={{ stroke: "#34414a" }} />
                  <YAxis tick={{ fill: "#64737d", fontSize: 9 }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [`${Number(value).toFixed(3)} packets`, "Projected drops"]} labelFormatter={(label) => `Time step ${label}`} />
                  <Line type="monotone" dataKey="dynamicLoss" name="Dynamic cost" stroke="#70e1b6" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : <ChartEmpty />}
          </div>
        </article>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[9px] text-slate-600">
        <span>Comparison accumulates route latency and estimated drops at the configured traffic rate.</span>
        <span>{timeline.length} recorded samples</span>
      </div>
    </section>
  );
}

function ChartEmpty() {
  return (
    <div className="flex h-full items-center justify-center rounded-md border border-dashed border-white/[0.07] text-[10px] text-slate-600">
      Start or step the simulation to record chart data.
    </div>
  );
}
