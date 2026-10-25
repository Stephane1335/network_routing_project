import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import type { Edge, Node } from "../types/network";
import { runDijkstra } from "../utils/routingEngine";

interface View2DijkstraProps {
  nodes: Node[];
  edges: Edge[];
  sourceId: string;
  destId: string;
}

function distanceLabel(distance: number | undefined): string {
  return distance === undefined || !Number.isFinite(distance) ? "∞" : distance.toFixed(1);
}

export function View2Dijkstra({ nodes, edges, sourceId, destId }: View2DijkstraProps) {
  const result = useMemo(
    () => runDijkstra(nodes, edges, sourceId, destId),
    [nodes, edges, sourceId, destId],
  );
  const steps = result.steps;
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const topologyKey = [
    ...nodes.map((node) => `${node.id}:${node.status}`),
    ...edges.map((edge) => `${edge.id}:${edge.source}:${edge.target}:${edge.status}`),
  ].join("|");
  const step = steps[Math.min(stepIndex, Math.max(steps.length - 1, 0))];
  const visited = new Set(step?.visitedNodes ?? []);
  const activeEdgeId = step?.activeEdge?.id;
  const nodesById = new Map(nodes.map((node) => [node.id, node]));

  useEffect(() => {
    setStepIndex(0);
    setIsPlaying(false);
  }, [topologyKey, sourceId, destId]);

  useEffect(() => {
    if (!isPlaying) return undefined;
    const timer = window.setInterval(() => {
      setStepIndex((current) => Math.min(current + 1, Math.max(steps.length - 1, 0)));
    }, 700);
    return () => window.clearInterval(timer);
  }, [isPlaying, steps.length]);

  useEffect(() => {
    if (isPlaying && stepIndex >= steps.length - 1) setIsPlaying(false);
  }, [isPlaying, stepIndex, steps.length]);

  const reset = () => {
    setIsPlaying(false);
    setStepIndex(0);
  };
  const stepForward = () => {
    setIsPlaying(false);
    setStepIndex((current) => Math.min(current + 1, Math.max(steps.length - 1, 0)));
  };
  const stepBack = () => {
    setIsPlaying(false);
    setStepIndex((current) => Math.max(0, current - 1));
  };

  return (
    <section className="panel mb-7 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div className="flex items-center gap-2">
          <div className="section-icon section-icon-blue"><SkipForward size={15} /></div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">View 2 · Dijkstra execution</h2>
            <p className="mt-1 text-[10px] text-slate-500">{nodesById.get(sourceId)?.label ?? sourceId} → {nodesById.get(destId)?.label ?? destId}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="mr-1 font-mono text-[10px] text-slate-500">
            {steps.length ? String(stepIndex + 1).padStart(2, "0") : "00"} / {String(steps.length).padStart(2, "0")}
          </span>
          <button className="secondary-button h-8 w-8 px-0" onClick={stepBack} disabled={stepIndex === 0} aria-label="Step back" title="Step back"><ChevronLeft size={15} /></button>
          <button
            className="primary-button h-8 min-w-20 px-2"
            onClick={() => {
              if (stepIndex >= steps.length - 1) setStepIndex(0);
              setIsPlaying((playing) => !playing);
            }}
            disabled={steps.length === 0}
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} fill="currentColor" />}
            {isPlaying ? "Pause" : "Play"}
          </button>
          <button className="secondary-button h-8 w-8 px-0" onClick={stepForward} disabled={stepIndex >= steps.length - 1} aria-label="Step forward" title="Step forward"><ChevronRight size={15} /></button>
          <button className="secondary-button h-8 w-8 px-0" onClick={reset} aria-label="Reset algorithm" title="Reset"><RotateCcw size={14} /></button>
        </div>
      </div>

      <div className="grid gap-0 lg:grid-cols-[minmax(0,1.5fr)_minmax(250px,.8fr)]">
        <div className="network-canvas relative min-h-[300px] border-b border-white/[0.05] lg:border-b-0 lg:border-r">
          <div className="canvas-label">TENTATIVE DISTANCES <span className="mx-1 text-slate-700">·</span> Dᵥ</div>
          <svg className="h-full w-full" viewBox="0 0 800 460" role="img" aria-label="Dijkstra shortest-path distances and active edge">
            <defs>
              <pattern id="dijkstra-grid" width="34" height="34" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="1" fill="#24323d" />
              </pattern>
            </defs>
            <rect width="800" height="460" fill="url(#dijkstra-grid)" />
            {edges.map((edge) => {
              const from = nodesById.get(edge.source);
              const to = nodesById.get(edge.target);
              if (!from || !to) return null;
              const highlighted = edge.id === activeEdgeId;
              const severed = edge.status === "severed";
              const x1 = from.x * 8;
              const y1 = from.y * 4.3 + 24;
              const x2 = to.x * 8;
              const y2 = to.y * 4.3 + 24;
              return (
                <g key={edge.id}>
                  <line
                    x1={x1} y1={y1} x2={x2} y2={y2}
                    stroke={highlighted ? "#82aaff" : severed ? "#3c4a53" : "#536772"}
                    strokeWidth={highlighted ? 3 : 1.5}
                    strokeDasharray={severed ? "5 6" : undefined}
                    opacity={highlighted ? 1 : .65}
                  />
                  <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 9} textAnchor="middle" className={highlighted ? "fill-blue-300 font-mono text-[10px]" : "edge-label"}>
                    {highlighted ? `${edge.currentCost.toFixed(1)}ms · relaxing` : `${edge.currentCost.toFixed(1)}ms`}
                  </text>
                </g>
              );
            })}
            {nodes.map((node) => {
              const x = node.x * 8;
              const y = node.y * 4.3 + 24;
              const distance = step?.currentShortestPaths[node.id];
              const isSource = node.id === sourceId;
              const isDestination = node.id === destId;
              const isVisited = visited.has(node.id);
              const fill = isSource ? "#173a31" : isVisited ? "#1d3045" : "#111a21";
              const stroke = isSource ? "#70e1b6" : isDestination ? "#c19bff" : isVisited ? "#82aaff" : "#566873";
              return (
                <g key={node.id}>
                  <circle cx={x} cy={y} r="17" fill={fill} stroke={stroke} strokeWidth={isDestination || isSource ? 2 : 1.5} />
                  <circle cx={x} cy={y} r="4" fill={stroke} />
                  <text x={x} y={y + 32} textAnchor="middle" className="node-label">{node.label}</text>
                  <text x={x} y={y - 24} textAnchor="middle" fill={distance === undefined ? "#74828b" : "#d8e5ed"} className="font-mono text-[10px]">
                    Dᵥ {distanceLabel(distance)}{distance === undefined ? "" : "ms"}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="flex flex-col p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-[.12em] text-slate-400">Current step</h3>
            {step && <span className="font-mono text-[10px] text-slate-600">#{step.stepNumber}</span>}
          </div>
          <p className="mt-3 min-h-[48px] text-sm leading-relaxed text-slate-300">
            {result.error ?? step?.explanation ?? "No execution steps are available."}
          </p>
          <div className="mt-4 border-t border-white/[0.06] pt-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[.12em] text-slate-400">Distance table</h3>
              <span className="text-[9px] text-slate-600">milliseconds</span>
            </div>
            <div className="space-y-1.5">
              {nodes.map((node) => {
                const distance = step?.currentShortestPaths[node.id];
                const isVisited = visited.has(node.id);
                return (
                  <div key={node.id} className={`flex items-center justify-between rounded px-2.5 py-1.5 ${isVisited ? "bg-blue-300/[0.06]" : "bg-white/[0.02]"}`}>
                    <span className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span className={`legend-dot ${node.id === sourceId ? "bg-mint" : isVisited ? "bg-blue-300" : "bg-slate-600"}`} />
                      {node.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">{distanceLabel(distance)}{distance === undefined ? "" : " ms"}</span>
                  </div>
                );
              })}
            </div>
          </div>
          {result.path && !isPlaying && stepIndex === steps.length - 1 && (
            <div className="mt-4 rounded-md border border-mint/10 bg-mint/[0.04] px-3 py-2.5">
              <p className="text-[9px] font-semibold uppercase tracking-wider text-mint">Shortest route · {result.cost.toFixed(1)} ms</p>
              <p className="mt-1 text-[10px] text-slate-400">{result.path.map((id) => nodesById.get(id)?.label ?? id).join(" → ")}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
