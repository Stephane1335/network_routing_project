import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, Network, RotateCcw, ShieldCheck } from "lucide-react";
import type { Edge, Node } from "../types/network";
import { computeDynamicLinkCost, runDijkstra } from "../utils/routingEngine";

interface VerificationSuiteProps {
  nodes: Node[];
  edges: Edge[];
  sourceId: string;
  destId: string;
  generationError: string | null;
  onDisconnectDestination: (destId: string) => void;
  onRestoreNetwork: () => void;
}

export function VerificationSuite({
  nodes,
  edges,
  sourceId,
  destId,
  generationError,
  onDisconnectDestination,
  onRestoreNetwork,
}: VerificationSuiteProps) {
  const liveRoute = useMemo(
    () => runDijkstra(nodes, edges, sourceId, destId),
    [nodes, edges, sourceId, destId],
  );
  const offlineCost = useMemo(() => {
    if (!liveRoute.path) return Number.POSITIVE_INFINITY;
    let total = 0;
    for (let index = 0; index < liveRoute.path.length - 1; index += 1) {
      const edge = edges.find(
        (candidate) =>
          candidate.source === liveRoute.path?.[index] &&
          candidate.target === liveRoute.path?.[index + 1],
      );
      const sourceNode = nodes.find((node) => node.id === liveRoute.path?.[index]);
      if (!edge || !sourceNode) return Number.POSITIVE_INFINITY;
      const cost = computeDynamicLinkCost(edge, sourceNode.queueSize, sourceNode.maxQueue);
      if (!Number.isFinite(cost)) return Number.POSITIVE_INFINITY;
      total += cost;
    }
    return total;
  }, [edges, liveRoute.path, nodes]);
  const difference = Math.abs(offlineCost - liveRoute.cost);
  const costMatches =
    Number.isFinite(offlineCost) &&
    Number.isFinite(liveRoute.cost) &&
    difference <= 0.01;
  const unreachable = !liveRoute.path || liveRoute.unreachable;
  const hasIncomingEdges = edges.some(
    (edge) => edge.target === destId && edge.status !== "severed",
  );
  const destinationLabel = nodes.find((node) => node.id === destId)?.label ?? destId;
  const generationHalted = unreachable && generationError !== null;

  return (
    <section className="panel mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div className="flex items-center gap-2">
          <div className="section-icon"><ShieldCheck size={15} /></div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Verification suite</h2>
            <p className="mt-1 text-[10px] text-slate-500">Numerical route-cost validation and complete-disconnection boundary test.</p>
          </div>
        </div>
        <span className="rounded border border-white/[0.06] px-2 py-1 font-mono text-[9px] uppercase tracking-wider text-slate-500">
          {sourceId} → {destId}
        </span>
      </div>

      <div className="grid md:grid-cols-2">
        <article className="border-b border-white/[0.05] p-5 md:border-b-0 md:border-r">
          <div className="flex items-center gap-2">
            <div className="section-icon section-icon-blue"><Network size={14} /></div>
            <h3 className="text-xs font-semibold text-slate-200">1 · Numerical path-cost check</h3>
          </div>
          {liveRoute.path ? (
            <>
              <p className="mt-3 text-[10px] leading-relaxed text-slate-500">
                Independently sum each dynamic link cost along the route returned by the live Dijkstra calculation.
              </p>
              <div className="mt-4 space-y-2 rounded-md border border-white/[0.05] bg-white/[0.015] p-3">
                <div className="flex items-center justify-between gap-3 text-[10px]">
                  <span className="text-slate-500">Offline Σ Cₑ(t)</span>
                  <span className="font-mono text-slate-200">{offlineCost.toFixed(4)} ms</span>
                </div>
                <div className="flex items-center justify-between gap-3 text-[10px]">
                  <span className="text-slate-500">Live route cost</span>
                  <span className="font-mono text-slate-200">{liveRoute.cost.toFixed(4)} ms</span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-white/[0.05] pt-2 text-[10px]">
                  <span className="text-slate-500">Absolute difference</span>
                  <span className="font-mono text-slate-300">{difference.toFixed(6)} ms</span>
                </div>
              </div>
              <div className={`mt-3 flex items-center gap-2 rounded-md border px-3 py-2.5 text-[10px] ${costMatches ? "border-mint/15 bg-mint/[0.04] text-mint" : "border-coral/15 bg-coral/[0.04] text-coral"}`}>
                {costMatches ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                {costMatches ? "PASS · Costs match within ±0.01 ms." : "FAIL · Recomputed path cost differs by more than 0.01 ms."}
              </div>
              <p className="mt-2 truncate text-[9px] text-slate-600">Path: {liveRoute.path.join(" → ")}</p>
            </>
          ) : (
            <div className="mt-4 rounded-md border border-amber/15 bg-amber/[0.04] px-3 py-3 text-[10px] text-amber">
              A finite path cost cannot be checked while the destination is unreachable.
            </div>
          )}
        </article>

        <article className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="section-icon section-icon-amber"><AlertTriangle size={14} /></div>
              <h3 className="text-xs font-semibold text-slate-200">2 · Complete-disconnection boundary check</h3>
            </div>
            <button
              className="secondary-button h-8 text-[10px]"
              onClick={hasIncomingEdges ? () => onDisconnectDestination(destId) : onRestoreNetwork}
            >
              {hasIncomingEdges ? "Disconnect Destination" : <><RotateCcw size={12} /> Restore network</>}
            </button>
          </div>

          {unreachable ? (
            <div role="alert" className="mt-4 rounded-md border border-coral/20 bg-coral/[0.055] p-3">
              <div className="flex items-center gap-2 text-coral">
                <AlertTriangle size={15} />
                <strong className="text-xs font-semibold">Target Unreachable</strong>
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
                No available route reaches {destinationLabel}. Hop count N<sub>hops</sub> = ∞.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="rounded border border-coral/10 bg-coral/[0.04] px-2 py-1 font-mono text-[9px] text-coral">N_hops = ∞</span>
                <span className={`rounded border px-2 py-1 font-mono text-[9px] ${generationHalted ? "border-mint/15 bg-mint/[0.04] text-mint" : "border-amber/15 bg-amber/[0.04] text-amber"}`}>
                  {generationHalted ? "GENERATION HALTED" : "CHECKING GENERATION"}
                </span>
              </div>
              {generationError && <p className="mt-2 break-words text-[9px] text-slate-500">{generationError}</p>}
            </div>
          ) : (
            <div className="mt-4 rounded-md border border-mint/10 bg-mint/[0.03] px-3 py-3">
              <div className="flex items-center gap-2 text-mint">
                <CheckCircle2 size={14} />
                <span className="text-[10px] font-medium">Destination {destinationLabel} is reachable.</span>
              </div>
              <p className="mt-2 text-[9px] leading-relaxed text-slate-500">
                Disconnecting the destination cuts all of its incoming links atomically and verifies that traffic generation stops cleanly.
              </p>
            </div>
          )}
          <p className="mt-3 text-[9px] text-slate-600">
            {hasIncomingEdges
              ? "Incoming destination links are available for the boundary test."
              : "Destination incoming links are disconnected. Restore network to reset the test."}
          </p>
        </article>
      </div>
    </section>
  );
}
