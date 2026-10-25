import { Activity, ChevronDown, Pause, Play, RotateCcw, SkipForward, Zap } from "lucide-react";
import type { Node, SimulationState } from "../types/network";

interface SimulationControlsProps {
  simulation: SimulationState;
  nodes: Node[];
  speed: number;
  sourceId: string;
  destId: string;
  onToggleRunning: () => void;
  onStep: () => void;
  onReset: () => void;
  onTrafficRateChange: (rate: number) => void;
  onSpeedChange: (speed: number) => void;
  onSourceDestChange: (source: string, dest: string) => void;
  onAlgorithmChange: (algorithm: SimulationState["routingAlgorithm"]) => void;
}

export function SimulationControls({
  simulation,
  nodes,
  speed,
  sourceId,
  destId,
  onToggleRunning,
  onStep,
  onReset,
  onTrafficRateChange,
  onSpeedChange,
  onSourceDestChange,
  onAlgorithmChange,
}: SimulationControlsProps) {
  return (
    <section className="panel p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="section-icon"><Zap size={15} /></div>
          <h2 className="text-sm font-semibold text-slate-100">Simulation</h2>
        </div>
        <span className={`status-tag ${simulation.isRunning ? "status-running" : "status-paused"}`}>
          <span className={simulation.isRunning ? "live-dot" : "pause-dot"} />
          {simulation.isRunning ? "RUNNING" : "PAUSED"}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-[1fr_auto_auto] gap-2">
        <button onClick={onToggleRunning} className="primary-button">
          {simulation.isRunning ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
          {simulation.isRunning ? "Pause" : "Run simulation"}
        </button>
        <button onClick={onStep} className="secondary-button" aria-label="Advance one simulation step" title="Advance one step">
          <SkipForward size={15} />
        </button>
        <button onClick={onReset} className="secondary-button" aria-label="Reset simulation" title="Reset simulation">
          <RotateCcw size={15} />
        </button>
      </div>

      <div className="control-divider" />

      <div className="flex items-center justify-between">
        <label htmlFor="algorithm" className="text-xs font-medium text-slate-300">Routing algorithm</label>
        <span className="text-[10px] uppercase tracking-wider text-slate-600">PATHFINDING</span>
      </div>
      <div className="select-wrap mt-2.5">
        <select
          id="algorithm"
          value={simulation.routingAlgorithm}
          onChange={(event) => onAlgorithmChange(event.target.value as SimulationState["routingAlgorithm"])}
        >
          <option value="dijkstra">Dijkstra's algorithm</option>
          <option value="bellman-ford">Bellman–Ford</option>
        </select>
        <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
        {simulation.routingAlgorithm === "dijkstra"
          ? "Finds the lowest-latency route through positive-cost links."
          : "Relaxes every link to find routes, including negative costs."}
      </p>

      <div className="control-divider" />

      <div className="flex items-center justify-between">
        <label htmlFor="traffic" className="text-xs font-medium text-slate-300">Traffic rate</label>
        <span className="font-mono text-xs text-slate-200">{simulation.trafficRate}<span className="ml-1 text-slate-500">pkt/s</span></span>
      </div>
      <input
        id="traffic"
        type="range"
        min="5"
        max="100"
        step="1"
        value={simulation.trafficRate}
        onChange={(event) => onTrafficRateChange(Number(event.target.value))}
        className="traffic-slider mt-4 w-full"
        style={{
          background: `linear-gradient(to right, #70e1b6 0%, #70e1b6 ${((simulation.trafficRate - 5) / 95) * 100}%, #29353e ${((simulation.trafficRate - 5) / 95) * 100}%, #29353e 100%)`,
        }}
      />
      <div className="mt-1 flex justify-between text-[10px] text-slate-600"><span>5 pkt/s</span><span>100 pkt/s</span></div>
      <div className="mt-4 flex items-center justify-between">
        <label htmlFor="speed" className="text-xs font-medium text-slate-300">Simulation speed</label>
        <span className="font-mono text-xs text-slate-200">{speed.toFixed(1)}<span className="ml-1 text-slate-500">×</span></span>
      </div>
      <input
        id="speed"
        type="range"
        min="0.5"
        max="3"
        step="0.1"
        value={speed}
        onChange={(event) => onSpeedChange(Number(event.target.value))}
        className="traffic-slider mt-4 w-full"
        style={{
          background: `linear-gradient(to right, #70e1b6 0%, #70e1b6 ${((speed - 0.5) / 2.5) * 100}%, #29353e ${((speed - 0.5) / 2.5) * 100}%, #29353e 100%)`,
        }}
      />
      <div className="mt-1 flex justify-between text-[10px] text-slate-600"><span>0.5×</span><span>3×</span></div>
      <div className="control-divider" />
      <div className="flex items-center justify-between">
        <label htmlFor="source-node" className="text-xs font-medium text-slate-300">Traffic route</label>
        <span className="text-[10px] uppercase tracking-wider text-slate-600">SOURCE / DEST</span>
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <div className="select-wrap">
          <select id="source-node" value={sourceId} onChange={(event) => onSourceDestChange(event.target.value, destId)} aria-label="Traffic source">
            {nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
          </select>
          <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-500" />
        </div>
        <div className="select-wrap">
          <select id="destination-node" value={destId} onChange={(event) => onSourceDestChange(sourceId, event.target.value)} aria-label="Traffic destination">
            {nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
          </select>
          <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-500" />
        </div>
      </div>
      <div className="mt-4 flex items-center gap-2 rounded-md bg-white/[0.025] px-3 py-2.5 text-[11px] text-slate-500">
        <Activity size={13} className="text-blue-300" />
        <span>Simulation time</span>
        <span className="ml-auto font-mono text-slate-300">T+{String(simulation.timeStep).padStart(4, "0")}</span>
      </div>
    </section>
  );
}
