import { useId, useState } from "react";
import { ArrowDown, ArrowUp, MousePointer2 } from "lucide-react";
import type { Edge, Node, Packet } from "../types/network";

interface View1TopologyProps {
  nodes: Node[];
  edges: Edge[];
  packets: Packet[];
  sourceId: string;
  destId: string;
  onSourceDestChange: (source: string, dest: string) => void;
  onSelectNode?: (nodeId: string) => void;
  onCutEdge?: (edgeId: string) => void;
}

const statusColors = {
  active: "#70e1b6",
  degraded: "#f5b95f",
  failed: "#ff737a",
} as const;

export function View1Topology({
  nodes,
  edges,
  packets,
  sourceId,
  destId,
  onSourceDestChange,
  onSelectNode,
  onCutEdge,
}: View1TopologyProps) {
  const markerId = useId().replace(/:/g, "");
  const [nextSelection, setNextSelection] = useState<"source" | "destination">("source");
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const source = nodesById.get(sourceId);
  const destination = nodesById.get(destId);

  const selectNode = (nodeId: string) => {
    onSelectNode?.(nodeId);
    if (nextSelection === "source") {
      onSourceDestChange(nodeId, destId);
      setNextSelection("destination");
    } else {
      onSourceDestChange(sourceId, nodeId);
      setNextSelection("source");
    }
  };

  return (
    <section className="panel min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-100">View 1 · Network topology</h2>
            <span className="live-pill"><span className="live-dot" /> LIVE VIEW</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">{nodes.length} nodes <span className="mx-1.5 text-slate-700">/</span> {edges.length} directional links</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-md border border-white/[0.07] px-2.5 py-1.5 text-[10px] text-slate-500">
            <MousePointer2 size={12} /> Click node to set {nextSelection}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.04] px-5 py-3">
        <span className="rounded border border-mint/20 bg-mint/5 px-2 py-1 text-[10px] text-mint">
          <ArrowUp size={11} className="mr-1 inline" /> Source: {source?.label ?? sourceId}
        </span>
        <span className="rounded border border-blue-300/20 bg-blue-300/5 px-2 py-1 text-[10px] text-blue-200">
          <ArrowDown size={11} className="mr-1 inline" /> Destination: {destination?.label ?? destId}
        </span>
        <span className="ml-auto text-[10px] text-slate-600">Select source first, then destination</span>
      </div>

      <div className="network-canvas relative">
        <div className="canvas-label"><MousePointer2 size={12} /> INTERACTIVE ROUTING MAP</div>
        <svg className="h-full w-full" viewBox="0 0 800 460" role="img" aria-label="Interactive directional network topology">
          <defs>
            <pattern id={`${markerId}-grid`} width="34" height="34" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="1" fill="#24323d" />
            </pattern>
            <marker id={`${markerId}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 1 L 9 5 L 0 9 z" fill="#7e929e" />
            </marker>
            <filter id={`${markerId}-glow`}>
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <rect width="800" height="460" fill={`url(#${markerId}-grid)`} />
          {edges.map((edge) => {
            const from = nodesById.get(edge.source);
            const to = nodesById.get(edge.target);
            if (!from || !to) return null;
            const x1 = from.x * 8;
            const y1 = from.y * 4.3 + 24;
            const x2 = to.x * 8;
            const y2 = to.y * 4.3 + 24;
            const color = edge.status === "severed" ? "#3c4a53" : edge.status === "congested" ? "#e7ad5c" : "#657984";
            const active = edge.status !== "severed";
            return (
              <g key={edge.id}>
                <line
                  x1={x1} y1={y1} x2={x2} y2={y2}
                  stroke={color}
                  strokeWidth={active ? 1.6 : 1.2}
                  opacity={active ? 0.82 : 0.5}
                  strokeDasharray={active ? undefined : "5 6"}
                  markerEnd={active ? `url(#${markerId}-arrow)` : undefined}
                />
                {active && <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth="1" strokeDasharray="3 9" className="flow-line" opacity=".65" />}
                <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 9} textAnchor="middle" className="edge-label">{edge.currentCost.toFixed(1)}ms</text>
                {edge.status === "congested" && <circle cx={(x1 + x2) / 2} cy={(y1 + y2) / 2} r="3" fill="#f5b95f" />}
              </g>
            );
          })}
          {packets.map((packet) => {
            if (packet.currentEdgeIndex >= packet.path.length - 1) return null;
            const from = nodesById.get(packet.path[packet.currentEdgeIndex]);
            const to = nodesById.get(packet.path[packet.currentEdgeIndex + 1]);
            if (!from || !to) return null;
            const progress = Math.min(1, Math.max(0, packet.progress));
            const x = (from.x + (to.x - from.x) * progress) * 8;
            const y = (from.y + (to.y - from.y) * progress) * 4.3 + 24;
            return <circle key={packet.id} cx={x} cy={y} r="3.4" fill="#82aaff" filter={`url(#${markerId}-glow)`} />;
          })}
          {nodes.map((node) => {
            const x = node.x * 8;
            const y = node.y * 4.3 + 24;
            const color = statusColors[node.status];
            const isSource = node.id === sourceId;
            const isDestination = node.id === destId;
            const ringColor = isSource ? "#70e1b6" : isDestination ? "#82aaff" : color;
            return (
              <g
                key={node.id}
                className="node-group"
                role="button"
                tabIndex={0}
                aria-label={`${node.label}, ${node.status}${isSource ? ", source" : ""}${isDestination ? ", destination" : ""}. Select as ${nextSelection}.`}
                onClick={() => selectNode(node.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectNode(node.id);
                  }
                }}
              >
                {(isSource || isDestination) && <circle cx={x} cy={y} r="23" fill={ringColor} opacity=".09" />}
                <circle cx={x} cy={y} r={isSource || isDestination ? 15 : 12} fill="#101a23" stroke={ringColor} strokeWidth={isSource || isDestination ? 2 : 1.5} />
                <circle cx={x} cy={y} r="4" fill={color} />
                {node.status === "degraded" && <circle cx={x + 14} cy={y - 13} r="4" fill="#f5b95f" stroke="#101a23" strokeWidth="2" />}
                <text x={x} y={y + 32} textAnchor="middle" className={`node-label ${isSource || isDestination ? "node-label-selected" : ""}`}>{node.label}</text>
                <text x={x} y={y + 44} textAnchor="middle" className="node-sub-label">{node.queueSize} / {node.maxQueue} pkt</text>
              </g>
            );
          })}
        </svg>
        <div className="absolute bottom-4 right-4 flex items-center gap-3 rounded-md border border-white/[0.06] bg-[#101a23]/90 px-3 py-2 text-[10px] text-slate-400 backdrop-blur">
          <span className="flex items-center gap-1.5"><i className="legend-dot bg-mint" /> Source</span>
          <span className="flex items-center gap-1.5"><i className="legend-dot bg-blue-300" /> Destination / packet</span>
          <span className="flex items-center gap-1.5"><i className="legend-dot bg-amber" /> Congested</span>
        </div>
      </div>
      {onCutEdge && (
        <div className="flex flex-wrap gap-2 border-t border-white/[0.05] px-4 py-3">
          {edges.map((edge) => (
            <button
              key={edge.id}
              className="secondary-button h-7 px-2 text-[10px]"
              disabled={edge.status === "severed"}
              onClick={() => onCutEdge(edge.id)}
            >
              {edge.source} → {edge.target}: {edge.status === "severed" ? "cut" : "cut link"}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
