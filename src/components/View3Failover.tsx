import { useEffect, useId, useState } from "react";
import { Cable, RotateCw } from "lucide-react";
import type { Edge, Node, Packet } from "../types/network";
import { runDijkstra } from "../utils/routingEngine";

interface View3FailoverProps {
  nodes: Node[];
  edges: Edge[];
  packets: Packet[];
  onCutEdge: (edgeId: string) => void;
}

interface RerouteVisual {
  cutEdgeId: string;
  paths: string[][];
}

export function View3Failover({ nodes, edges, packets, onCutEdge }: View3FailoverProps) {
  const markerId = useId().replace(/:/g, "");
  const [rerouteVisual, setRerouteVisual] = useState<RerouteVisual | null>(null);
  const nodesById = new Map(nodes.map((node) => [node.id, node]));

  useEffect(() => {
    if (!rerouteVisual) return undefined;
    const timeout = window.setTimeout(() => setRerouteVisual(null), 2600);
    return () => window.clearTimeout(timeout);
  }, [rerouteVisual]);

  const cutLink = (edge: Edge) => {
    if (edge.status === "severed") return;
    const affected = packets.filter((packet) =>
      packet.path.slice(packet.currentEdgeIndex).some(
        (nodeId, index, remainingPath) =>
          nodeId === edge.source && remainingPath[index + 1] === edge.target,
      ),
    );
    const availableEdges = edges.map((candidate) =>
      candidate.id === edge.id ? { ...candidate, status: "severed" as const } : candidate,
    );
    const paths = affected.flatMap((packet) => {
      const currentNodeId = packet.path[packet.currentEdgeIndex];
      if (!currentNodeId) return [];
      const route = runDijkstra(nodes, availableEdges, currentNodeId, packet.targetId);
      return route.path && route.path.length > 1 ? [route.path] : [];
    });
    setRerouteVisual({ cutEdgeId: edge.id, paths });
    onCutEdge(edge.id);
  };

  return (
    <section className="panel mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div className="flex items-center gap-2">
          <div className="section-icon section-icon-amber"><Cable size={15} /></div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">View 3 · Link failover</h2>
            <p className="mt-1 text-[10px] text-slate-500">Cut a live link to see packets branch onto alternate paths.</p>
          </div>
        </div>
        {rerouteVisual && (
          <span className="flex items-center gap-1.5 rounded border border-mint/15 bg-mint/[0.05] px-2 py-1 text-[9px] font-medium uppercase tracking-wider text-mint">
            <RotateCw size={11} className="animate-spin" /> Route recalculated
          </span>
        )}
      </div>

      <div className="network-canvas relative h-[340px]">
        <div className="canvas-label">FAILOVER SIMULATION <span className="mx-1 text-slate-700">·</span> CLICK A LINK TO CUT</div>
        <svg className="h-full w-full" viewBox="0 0 800 460" role="img" aria-label="Interactive network link failover simulation">
          <defs>
            <pattern id={`${markerId}-grid`} width="34" height="34" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="1" fill="#24323d" />
            </pattern>
            <marker id={`${markerId}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M 0 1 L 9 5 L 0 9 z" fill="#697d88" />
            </marker>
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
            const cut = edge.status === "severed";
            const justCut = rerouteVisual?.cutEdgeId === edge.id;
            return (
              <g
                key={edge.id}
                role="button"
                tabIndex={cut ? -1 : 0}
                aria-label={`${edge.source} to ${edge.target}, ${cut ? "severed" : "click to cut link"}`}
                onClick={() => cutLink(edge)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    cutLink(edge);
                  }
                }}
                className={cut ? "cursor-not-allowed" : "cursor-pointer"}
              >
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth="18" />
                <line
                  x1={x1} y1={y1} x2={x2} y2={y2}
                  stroke={cut ? "#ff737a" : edge.status === "congested" ? "#f5b95f" : "#657984"}
                  strokeWidth={justCut ? 3 : 1.6}
                  strokeDasharray={cut ? "7 6" : undefined}
                  markerEnd={cut ? undefined : `url(#${markerId}-arrow)`}
                  className={justCut ? "cut-flash" : undefined}
                />
                {!cut && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 8} textAnchor="middle" className="edge-label">{edge.currentCost.toFixed(0)}ms</text>}
                {justCut && (
                  <>
                    <path d={`M ${(x1 + x2) / 2 - 9} ${(y1 + y2) / 2 - 9} l 18 18 M ${(x1 + x2) / 2 + 9} ${(y1 + y2) / 2 - 9} l -18 18`} stroke="#ff737a" strokeWidth="2" />
                    <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 + 24} textAnchor="middle" fill="#ff8b91" className="font-mono text-[9px]">LINK CUT</text>
                  </>
                )}
              </g>
            );
          })}

          {rerouteVisual?.paths.map((path, pathIndex) => {
            const points = path
              .map((nodeId) => nodesById.get(nodeId))
              .filter((node): node is Node => node !== undefined)
              .map((node) => `${node.x * 8},${node.y * 4.3 + 24}`)
              .join(" ");
            if (!points) return null;
            const firstNode = nodesById.get(path[0]);
            const secondNode = nodesById.get(path[1]);
            const cutEdge = edges.find((edge) => edge.id === rerouteVisual.cutEdgeId);
            const cutFrom = cutEdge ? nodesById.get(cutEdge.source) : undefined;
            const cutTo = cutEdge ? nodesById.get(cutEdge.target) : undefined;
            const branch = firstNode && secondNode && cutFrom && cutTo
              ? `M ${(cutFrom.x + cutTo.x) * 4} ${(cutFrom.y + cutTo.y) * 2.15 + 24} Q ${firstNode.x * 8} ${firstNode.y * 4.3} ${secondNode.x * 8} ${secondNode.y * 4.3 + 24}`
              : "";
            return (
              <g key={`${pathIndex}-${points}`}>
                <polyline points={points} fill="none" stroke="#70e1b6" strokeWidth="3" strokeDasharray="5 7" className="reroute-line" />
                {branch && <path d={branch} fill="none" stroke="#70e1b6" strokeWidth="1.5" strokeDasharray="3 5" className="reroute-branch" />}
                <text x={secondNode ? secondNode.x * 8 : 0} y={secondNode ? secondNode.y * 4.3 + 12 : 0} textAnchor="middle" fill="#70e1b6" className="font-mono text-[9px]">ALT PATH</text>
              </g>
            );
          })}

          {packets.map((packet) => {
            if (packet.currentEdgeIndex >= packet.path.length - 1) return null;
            const from = nodesById.get(packet.path[packet.currentEdgeIndex]);
            const to = nodesById.get(packet.path[packet.currentEdgeIndex + 1]);
            if (!from || !to) return null;
            const progress = Math.max(0, Math.min(1, packet.progress));
            return (
              <circle
                key={packet.id}
                cx={(from.x + (to.x - from.x) * progress) * 8}
                cy={(from.y + (to.y - from.y) * progress) * 4.3 + 24}
                r="3.5"
                fill="#82aaff"
                className="packet-particle"
              />
            );
          })}

          {nodes.map((node) => (
            <g key={node.id}>
              <circle cx={node.x * 8} cy={node.y * 4.3 + 24} r="12" fill="#101a23" stroke={node.status === "failed" ? "#ff737a" : "#70e1b6"} strokeWidth="1.5" />
              <circle cx={node.x * 8} cy={node.y * 4.3 + 24} r="4" fill={node.status === "failed" ? "#ff737a" : "#70e1b6"} />
              <text x={node.x * 8} y={node.y * 4.3 + 58} textAnchor="middle" className="node-label">{node.label}</text>
            </g>
          ))}
        </svg>
      </div>

      <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {edges.map((edge) => (
          <button
            key={edge.id}
            onClick={() => cutLink(edge)}
            disabled={edge.status === "severed"}
            className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-left transition-colors ${edge.status === "severed" ? "border-coral/15 bg-coral/[0.04]" : "border-white/[0.05] bg-white/[0.015] hover:border-amber/20"}`}
          >
            <span className="min-w-0 truncate text-[11px] text-slate-300">{nodesById.get(edge.source)?.label} → {nodesById.get(edge.target)?.label}</span>
            <span className={`shrink-0 font-mono text-[9px] uppercase ${edge.status === "severed" ? "text-coral" : "text-slate-500"}`}>{edge.status === "severed" ? "cut" : "cut link"}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
