import { useEffect, useState } from "react";
import { Activity, Gauge, History, Radio } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Edge, Node } from "../types/network";
import type { SimulationHistoryFrame } from "../hooks/useNetworkSimulation";

interface View6DiagnosticsProps {
  nodes: Node[];
  edges: Edge[];
  timeline: SimulationHistoryFrame[];
  timeStep: number;
}

function utilizationColor(utilization: number): string {
  if (utilization >= 1) return "#ff737a";
  if (utilization >= 0.8) return "#f5b95f";
  if (utilization >= 0.5) return "#82aaff";
  return "#70e1b6";
}

export function View6Diagnostics({ nodes, edges, timeline, timeStep }: View6DiagnosticsProps) {
  const [frameIndex, setFrameIndex] = useState(Math.max(0, timeline.length - 1));
  const [followLive, setFollowLive] = useState(true);

  useEffect(() => {
    if (followLive) setFrameIndex(Math.max(0, timeline.length - 1));
    else if (frameIndex >= timeline.length) setFrameIndex(Math.max(0, timeline.length - 1));
  }, [followLive, frameIndex, timeline.length]);

  const frame = timeline[frameIndex];
  const displayNodes: Node[] = frame?.nodes ?? nodes;
  const displayEdges: Edge[] = frame?.edges ?? edges;
  const displayTimeStep = frame?.timeStep ?? timeStep;
  const throughput = frame?.throughputMbps ??
    edges.reduce((total, edge) => total + (edge.status === "severed" ? 0 : edge.flowRate), 0);
  const totalCapacity = displayEdges.reduce(
    (total, edge) => total + (edge.status === "severed" ? 0 : edge.capacity),
    0,
  );
  const throughputRatio = totalCapacity > 0 ? Math.min(1, throughput / totalCapacity) : 0;
  const chartData = timeline.map((sample) => ({
    time: sample.timeStep,
    drops: sample.metrics.droppedPackets,
  }));
  const startAngle = -210;
  const endAngle = 30;
  const radius = 66;
  const pointAt = (angle: number) => ({
    x: 82 + radius * Math.cos((angle * Math.PI) / 180),
    y: 82 + radius * Math.sin((angle * Math.PI) / 180),
  });
  const gaugeStart = pointAt(startAngle);
  const gaugeEnd = pointAt(endAngle);
  const angle = startAngle + (endAngle - startAngle) * throughputRatio;
  const gaugeCurrent = pointAt(angle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  const gaugePath = `M ${gaugeStart.x} ${gaugeStart.y} A ${radius} ${radius} 0 ${largeArc} 1 ${gaugeEnd.x} ${gaugeEnd.y}`;
  const filledPath = `M ${gaugeStart.x} ${gaugeStart.y} A ${radius} ${radius} 0 ${largeArc} 1 ${gaugeCurrent.x} ${gaugeCurrent.y}`;
  const drops = frame?.metrics.droppedPackets ?? 0;

  return (
    <section className="panel mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div className="flex items-center gap-2">
          <div className="section-icon section-icon-blue"><Activity size={15} /></div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">View 6 · Network diagnostics</h2>
            <p className="mt-1 text-[10px] text-slate-500">Edge utilization, aggregate throughput, and cumulative packet drops.</p>
          </div>
        </div>
        <button
          className={`secondary-button h-8 text-[10px] ${followLive ? "border-mint/20 text-mint" : ""}`}
          onClick={() => {
            setFollowLive(true);
            setFrameIndex(Math.max(0, timeline.length - 1));
          }}
        >
          <Radio size={12} /> {followLive ? "Live" : "Return to live"}
        </button>
      </div>

      <div className="grid border-b border-white/[0.05] md:grid-cols-[minmax(0,1.1fr)_minmax(240px,.8fr)]">
        <div className="p-5 md:border-r md:border-white/[0.05]">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-slate-200">Edge utilization heatmap</h3>
              <p className="mt-1 text-[10px] text-slate-600">Offered traffic ÷ link capacity at T+{String(displayTimeStep).padStart(4, "0")}</p>
            </div>
            <span className="flex items-center gap-1.5 text-[9px] text-slate-600"><span className="legend-dot bg-coral" /> Over capacity</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {displayEdges.map((edge) => {
              const utilization = edge.capacity > 0 ? edge.flowRate / edge.capacity : edge.flowRate > 0 ? Infinity : 0;
              const color = utilizationColor(utilization);
              return (
                <article key={edge.id} className="rounded-md border border-white/[0.05] bg-white/[0.015] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[10px] text-slate-400">{displayNodes.find((node) => node.id === edge.source)?.label} → {displayNodes.find((node) => node.id === edge.target)?.label}</p>
                    <span className={`shrink-0 font-mono text-[9px] ${edge.status === "severed" ? "text-slate-600" : ""}`} style={{ color: edge.status === "severed" ? undefined : color }}>{edge.status === "severed" ? "CUT" : `${(utilization * 100).toFixed(0)}%`}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${edge.status === "severed" ? 0 : Math.max(2, Math.min(utilization * 100, 100))}%`, backgroundColor: color, boxShadow: utilization >= 0.8 ? `0 0 8px ${color}66` : undefined }}
                    />
                  </div>
                  <p className="mt-1.5 font-mono text-[9px] text-slate-600">{edge.flowRate.toFixed(0)} / {edge.capacity} Mbps</p>
                </article>
              );
            })}
          </div>
          {displayEdges.length === 0 && <p className="text-[10px] text-slate-600">No network links to display.</p>}
        </div>

        <div className="flex flex-col items-center justify-center p-5">
          <div className="mb-1 flex items-center gap-2 self-start">
            <Gauge size={14} className="text-blue-300" />
            <h3 className="text-xs font-semibold text-slate-200">Aggregate throughput</h3>
          </div>
          <svg viewBox="0 0 164 106" className="mt-2 w-full max-w-[230px]" role="img" aria-label={`Aggregate throughput ${throughput.toFixed(0)} megabits per second`}>
            <path d={gaugePath} fill="none" stroke="#26343d" strokeWidth="10" strokeLinecap="round" />
            <path d={filledPath} fill="none" stroke="#82aaff" strokeWidth="10" strokeLinecap="round" />
            <text x="82" y="69" textAnchor="middle" fill="#e2eaf0" fontFamily="DM Mono, monospace" fontSize="21" fontWeight="600">{throughput.toFixed(0)}</text>
            <text x="82" y="86" textAnchor="middle" fill="#70808a" fontFamily="DM Sans, sans-serif" fontSize="9">Mbps active-link sum</text>
          </svg>
          <div className="flex w-full max-w-[230px] justify-between font-mono text-[9px] text-slate-600">
            <span>0</span><span>{totalCapacity.toFixed(0)} Mbps capacity</span>
          </div>
          <div className="mt-4 grid w-full max-w-[230px] grid-cols-2 gap-2">
            <div className="rounded-md border border-white/[0.05] bg-white/[0.015] p-2.5">
              <p className="text-[9px] uppercase tracking-wider text-slate-600">Link utilization</p>
              <p className="mt-1 font-mono text-sm text-blue-200">{(throughputRatio * 100).toFixed(1)}%</p>
            </div>
            <div className="rounded-md border border-white/[0.05] bg-white/[0.015] p-2.5">
              <p className="text-[9px] uppercase tracking-wider text-slate-600">Packet drops</p>
              <p className="mt-1 font-mono text-sm text-coral">{drops}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History size={14} className="text-slate-500" />
            <h3 className="text-xs font-semibold text-slate-200">Cumulative packet drops</h3>
          </div>
          <span className="font-mono text-[9px] text-slate-600">{timeline.length} history points</span>
        </div>
        <div className="h-[180px] w-full">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 10, bottom: 0, left: -18 }}>
                <defs>
                  <linearGradient id="dropFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ff737a" stopOpacity=".28" />
                    <stop offset="95%" stopColor="#ff737a" stopOpacity=".01" />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#26343d" strokeDasharray="3 5" vertical={false} />
                <XAxis dataKey="time" tick={{ fill: "#64737d", fontSize: 9 }} tickLine={false} axisLine={{ stroke: "#34414a" }} />
                <YAxis tick={{ fill: "#64737d", fontSize: 9 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: "#111b24", border: "1px solid rgba(255,255,255,.1)", borderRadius: "6px", color: "#d7e0e7", fontSize: "11px" }}
                  formatter={(value) => [Number(value), "Dropped packets"]}
                  labelFormatter={(label) => `Time step ${label}`}
                />
                <Area type="monotone" dataKey="drops" stroke="#ff737a" strokeWidth={2} fill="url(#dropFill)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center rounded-md border border-dashed border-white/[0.07] text-[10px] text-slate-600">Run or step the simulation to record diagnostic history.</div>
          )}
        </div>

        <div className="mt-4 rounded-md border border-white/[0.05] bg-white/[0.015] px-4 py-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="history-scrubber" className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Historic time scrubber</label>
            <span className="font-mono text-[10px] text-slate-300">
              {frame ? `T+${String(frame.timeStep).padStart(4, "0")}` : "No snapshots"}
              {!followLive && <span className="ml-2 text-amber">HISTORIC</span>}
            </span>
          </div>
          <input
            id="history-scrubber"
            type="range"
            min="0"
            max={Math.max(0, timeline.length - 1)}
            step="1"
            value={Math.min(frameIndex, Math.max(0, timeline.length - 1))}
            disabled={timeline.length < 2}
            onChange={(event) => {
              setFollowLive(false);
              setFrameIndex(Number(event.target.value));
            }}
            className="traffic-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[9px] text-slate-600">
            <span>{timeline.length ? `T+${String(timeline[0].timeStep).padStart(4, "0")}` : "—"}</span>
            <span>{timeline.length ? `T+${String(timeline[timeline.length - 1].timeStep).padStart(4, "0")}` : "—"}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
