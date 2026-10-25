import { useEffect, useState } from "react";
import { ChevronDown, Gauge, TriangleAlert } from "lucide-react";
import type { Edge, Node } from "../types/network";
import type { SimulationLogEntry } from "../hooks/useNetworkSimulation";

interface View4CongestionProps {
  nodes: Node[];
  edges: Edge[];
  history: SimulationLogEntry[];
  onSetEdgeFlowRate: (edgeId: string, rate: number) => void;
}

export function View4Congestion({
  nodes,
  edges,
  history,
  onSetEdgeFlowRate,
}: View4CongestionProps) {
  const [selectedNodeId, setSelectedNodeId] = useState(
    nodes.find((node) => edges.some((edge) => edge.target === node.id && edge.status !== "severed"))?.id ??
      nodes[0]?.id ??
      "",
  );
  const selectedNode = nodes.find((node) => node.id === selectedNodeId);
  const connectedEdges = edges.filter((edge) => edge.target === selectedNodeId && edge.status !== "severed");
  const [selectedEdgeId, setSelectedEdgeId] = useState(connectedEdges[0]?.id ?? "");
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId);
  const overloaded = selectedEdge !== undefined && selectedEdge.flowRate > selectedEdge.capacity;
  const utilization = selectedEdge && selectedEdge.capacity > 0
    ? selectedEdge.flowRate / selectedEdge.capacity
    : 0;
  const queueRatio = selectedNode && selectedNode.maxQueue > 0
    ? selectedNode.queueSize / selectedNode.maxQueue
    : 0;
  const queueIsCritical = overloaded || queueRatio >= 0.8;
  const displayedQueue = selectedNode
    ? Math.max(0, Math.min(selectedNode.maxQueue, selectedNode.queueSize))
    : 0;
  const segmentCount = 24;
  const filledSegments = selectedNode && selectedNode.maxQueue > 0
    ? Math.ceil((displayedQueue / selectedNode.maxQueue) * segmentCount)
    : 0;
  const recentDrops = history.filter((entry) => entry.kind === "drop" && entry.nodeId === selectedNodeId).slice(-4);

  useEffect(() => {
    if (!nodes.some((node) => node.id === selectedNodeId)) {
      setSelectedNodeId(nodes[0]?.id ?? "");
    }
  }, [nodes, selectedNodeId]);

  useEffect(() => {
    const stillConnected = connectedEdges.some((edge) => edge.id === selectedEdgeId);
    if (!stillConnected) setSelectedEdgeId(connectedEdges[0]?.id ?? "");
  }, [connectedEdges, selectedEdgeId]);

  const sliderMax = selectedEdge ? Math.max(1, selectedEdge.capacity * 2) : 1;
  const displayRate = selectedEdge ? Math.min(selectedEdge.flowRate, sliderMax) : 0;

  return (
    <section className="panel mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div className="flex items-center gap-2">
          <div className={`section-icon ${queueIsCritical ? "section-icon-amber" : ""}`}><Gauge size={15} /></div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">View 4 · Queue buffer inspector</h2>
            <p className="mt-1 text-[10px] text-slate-500">Inspect router occupancy and simulate offered link load in Mbps.</p>
          </div>
        </div>
        {overloaded && (
          <span className="flex items-center gap-1.5 rounded border border-coral/20 bg-coral/[0.06] px-2 py-1 text-[9px] font-medium uppercase tracking-wider text-coral">
            <TriangleAlert size={12} /> Link overloaded
          </span>
        )}
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(300px,1fr)]">
        <div className="flex items-center justify-center border-b border-white/[0.05] p-6 lg:border-b-0 lg:border-r">
          <div className="flex w-full max-w-md items-center gap-7 rounded-lg border border-white/[0.06] bg-[#0d151c] p-5">
            <div className="relative flex h-[250px] w-[82px] shrink-0 flex-col-reverse gap-[3px] overflow-hidden rounded-t-xl border border-white/[0.12] bg-[#111d26] p-2">
              {Array.from({ length: segmentCount }, (_, index) => {
                const filled = index < filledSegments;
                return (
                  <span
                    key={index}
                    className={`h-[7px] w-full rounded-[2px] transition-colors duration-300 ${filled ? queueIsCritical ? "bg-coral shadow-[0_0_8px_rgba(255,115,122,.22)]" : "bg-mint/80" : "bg-white/[0.035]"}`}
                    style={{ transitionDelay: `${index * 12}ms` }}
                  />
                );
              })}
              <span className={`absolute -right-2 top-1/2 h-3 w-3 -translate-y-1/2 rotate-45 border-r border-t bg-[#111d26] ${queueIsCritical ? "border-coral" : "border-mint"}`} />
              {overloaded && Array.from({ length: 4 }, (_, index) => (
                <span key={`drop-${index}`} className="drop-particle" style={{ animationDelay: `${index * 220}ms` }} />
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[9px] font-semibold uppercase tracking-[.14em] text-slate-600">Router buffer</p>
              <h3 className="mt-1 truncate text-sm font-semibold text-slate-200">{selectedNode?.label ?? "No node selected"}</h3>
              <p className="mt-1 font-mono text-[9px] text-slate-600">{selectedNode?.id.toUpperCase() ?? "—"} · {selectedNode?.status ?? "offline"}</p>
              <p className={`mt-6 font-mono text-[27px] font-semibold tracking-tight ${queueIsCritical ? "text-coral" : "text-slate-100"}`}>
                {selectedNode?.queueSize ?? 0}<span className="ml-1 text-xs font-normal text-slate-500">/ {selectedNode?.maxQueue ?? 0}</span>
              </p>
              <p className="mt-1 text-[10px] text-slate-500">packets buffered</p>
              <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/[0.07]">
                <div className={`h-full transition-all ${queueIsCritical ? "bg-coral" : "bg-mint"}`} style={{ width: `${Math.max(0, Math.min(100, queueRatio * 100))}%` }} />
              </div>
              <p className={`mt-2 text-[10px] ${queueIsCritical ? "text-coral" : "text-slate-500"}`}>
                {overloaded ? "Drops on overloaded incoming link" : queueRatio >= .8 ? "Buffer nearing capacity" : `${(queueRatio * 100).toFixed(0)}% buffer utilization`}
              </p>
            </div>
          </div>
        </div>

        <div className="p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-wider text-slate-500">Router node</span>
              <span className="select-wrap block">
                <select value={selectedNodeId} onChange={(event) => setSelectedNodeId(event.target.value)}>
                  {nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
                </select>
                <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
              </span>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-wider text-slate-500">Incoming link</span>
              <span className="select-wrap block">
                <select value={selectedEdgeId} onChange={(event) => setSelectedEdgeId(event.target.value)} disabled={connectedEdges.length === 0}>
                  {connectedEdges.map((edge) => <option key={edge.id} value={edge.id}>{nodes.find((node) => node.id === edge.source)?.label} → {selectedNode?.label}</option>)}
                </select>
                <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
              </span>
            </label>
          </div>

          {selectedEdge ? (
            <>
              <div className="mt-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-300">Offered traffic</p>
                  <p className="mt-1 text-[10px] text-slate-600">Adjust Mbps to test this link’s capacity</p>
                </div>
                <p className={`font-mono text-sm ${overloaded ? "text-coral" : "text-slate-200"}`}>{selectedEdge.flowRate.toFixed(0)} <span className="text-[10px] text-slate-500">/ {selectedEdge.capacity} Mbps</span></p>
              </div>
              <input
                aria-label="Offered traffic in megabits per second"
                type="range"
                min="0"
                max={sliderMax}
                step="1"
                value={displayRate}
                onChange={(event) => onSetEdgeFlowRate(selectedEdge.id, Number(event.target.value))}
                className="traffic-slider mt-4 w-full"
                style={{
                  background: `linear-gradient(to right, ${overloaded ? "#ff737a" : "#70e1b6"} 0%, ${overloaded ? "#ff737a" : "#70e1b6"} ${Math.min(100, utilization * 50)}%, #29353e ${Math.min(100, utilization * 50)}%, #29353e 100%)`,
                }}
              />
              <div className="mt-1 flex justify-between text-[9px] text-slate-600"><span>0 Mbps</span><span>{sliderMax} Mbps</span></div>
              <div className={`mt-4 rounded-md border px-3 py-2.5 ${overloaded ? "border-coral/15 bg-coral/[0.04]" : "border-white/[0.05] bg-white/[0.015]"}`}>
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-500">Link utilization</span>
                  <span className={`font-mono ${overloaded ? "text-coral" : "text-slate-300"}`}>{(utilization * 100).toFixed(0)}%</span>
                </div>
                {overloaded && <p className="mt-1.5 text-[10px] leading-relaxed text-coral">Traffic exceeds capacity by {(selectedEdge.flowRate - selectedEdge.capacity).toFixed(0)} Mbps. Packets using this link are discarded and animated in red.</p>}
              </div>
            </>
          ) : (
            <p className="mt-5 rounded-md border border-white/[0.05] bg-white/[0.015] p-3 text-[11px] text-slate-500">No active incoming link for this node.</p>
          )}

          <div className="mt-5 border-t border-white/[0.06] pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Recent drops</h3>
              <span className="text-[9px] text-slate-600">{recentDrops.length} at this node</span>
            </div>
            {recentDrops.length === 0 ? (
              <p className="text-[10px] text-slate-600">No recent packet drops recorded.</p>
            ) : (
              <div className="space-y-1.5">
                {recentDrops.reverse().map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-2 rounded bg-coral/[0.035] px-2.5 py-1.5">
                    <span className="truncate text-[10px] text-slate-400">{entry.message}</span>
                    {entry.packetLoss !== undefined && <span className="shrink-0 font-mono text-[9px] text-coral">{entry.packetLoss.toFixed(1)}%</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
