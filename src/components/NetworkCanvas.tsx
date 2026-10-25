import { Activity, Maximize2, MousePointer2 } from "lucide-react";
import type { Edge, Node, Packet } from "../types/network";

interface NetworkCanvasProps {
  nodes: Node[];
  edges: Edge[];
  packets: Packet[];
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
}

const statusColors = {
  active: "#70e1b6",
  degraded: "#f5b95f",
  failed: "#ff737a",
} as const;

export function NetworkCanvas({
  nodes,
  edges,
  packets,
  selectedNodeId,
  onSelectNode,
}: NetworkCanvasProps) {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));

  return (
    <section className="panel min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-100">Network topology</h2>
            <span className="live-pill"><span className="live-dot" /> LIVE VIEW</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">7 nodes <span className="mx-1.5 text-slate-700">/</span> 10 links <span className="mx-1.5 text-slate-700">/</span> North America</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-md border border-white/[0.07] px-2.5 py-1.5 text-[10px] text-slate-500 sm:flex">
            <MousePointer2 size={12} /> Select a node
          </span>
          <button className="icon-button" aria-label="Expand network topology">
            <Maximize2 size={15} />
          </button>
        </div>
      </div>

      <div className="network-canvas relative">
        <div className="canvas-label"><Activity size={12} /> ROUTING MAP <span className="mx-1 text-slate-700">·</span> 3 ACTIVE FLOWS</div>
        <svg className="h-full w-full" viewBox="0 0 800 460" role="img" aria-label="Interactive network topology showing seven nodes and their connections">
          <defs>
            <pattern id="grid" width="34" height="34" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="1" fill="#24323d" />
            </pattern>
            <filter id="glow">
              <feGaussianBlur stdDeviation="3" result="coloredBlur" />
              <feMerge><feMergeNode in="coloredBlur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <rect width="800" height="460" fill="url(#grid)" />
          {edges.map((edge) => {
            const source = nodesById.get(edge.source);
            const target = nodesById.get(edge.target);
            if (!source || !target) return null;
            const stroke = edge.status === "severed" ? "#3c4a53" : edge.status === "congested" ? "#e7ad5c" : "#536772";
            const x1 = source.x * 8;
            const y1 = source.y * 4.3 + 24;
            const x2 = target.x * 8;
            const y2 = target.y * 4.3 + 24;
            return (
              <g key={edge.id}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth="1.5" opacity={edge.status === "severed" ? 0.52 : 0.75} strokeDasharray={edge.status === "severed" ? "5 6" : undefined} />
                {edge.status !== "severed" && <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth="1" strokeDasharray="3 8" className="flow-line" opacity="0.56" />}
                <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 9} textAnchor="middle" className="edge-label">{edge.currentCost}ms</text>
                {edge.status === "congested" && <circle cx={(x1 + x2) / 2} cy={(y1 + y2) / 2} r="3.5" fill="#f5b95f" filter="url(#glow)" />}
              </g>
            );
          })}
          {packets.map((packet) => {
            if (packet.currentEdgeIndex >= packet.path.length - 1) return null;
            const from = nodesById.get(packet.path[packet.currentEdgeIndex]);
            const to = nodesById.get(packet.path[packet.currentEdgeIndex + 1]);
            if (!from || !to) return null;
            const progress = packet.progress;
            const x = (from.x + (to.x - from.x) * progress) * 8;
            const y = (from.y + (to.y - from.y) * progress) * 4.3 + 24;
            return <circle key={packet.id} cx={x} cy={y} r="3.3" fill="#82aaff" filter="url(#glow)" />;
          })}
          {nodes.map((node) => {
            const x = node.x * 8;
            const y = node.y * 4.3 + 24;
            const selected = selectedNodeId === node.id;
            const color = statusColors[node.status];
            return (
              <g key={node.id} className="node-group" role="button" tabIndex={0} aria-label={`${node.label}, ${node.status} node`} onClick={() => onSelectNode(node.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") onSelectNode(node.id); }}>
                {selected && <circle cx={x} cy={y} r="24" fill={color} opacity="0.08" />}
                <circle cx={x} cy={y} r={selected ? 15 : 12} fill="#101a23" stroke={color} strokeWidth={selected ? 2 : 1.5} />
                <circle cx={x} cy={y} r="4" fill={color} />
                {node.status === "degraded" && <circle cx={x + 14} cy={y - 13} r="4" fill="#f5b95f" stroke="#101a23" strokeWidth="2" />}
                <text x={x} y={y + 32} textAnchor="middle" className={`node-label ${selected ? "node-label-selected" : ""}`}>{node.label}</text>
                <text x={x} y={y + 44} textAnchor="middle" className="node-sub-label">{node.queueSize} / {node.maxQueue} pkt</text>
              </g>
            );
          })}
        </svg>
        <div className="absolute bottom-4 right-4 flex items-center gap-3 rounded-md border border-white/[0.06] bg-[#101a23]/90 px-3 py-2 text-[10px] text-slate-400 backdrop-blur">
          <span className="flex items-center gap-1.5"><i className="legend-dot bg-mint" /> Active</span>
          <span className="flex items-center gap-1.5"><i className="legend-dot bg-amber" /> Degraded</span>
          <span className="flex items-center gap-1.5"><i className="legend-line" /> Severed</span>
        </div>
      </div>
    </section>
  );
}
