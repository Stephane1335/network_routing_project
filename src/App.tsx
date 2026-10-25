import { lazy, Suspense, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  Bell,
  ChevronRight,
  CircleHelp,
  Clock3,
  Command,
  Cpu,
  Gauge,
  GitBranch,
  Radio,
  Settings2,
  ShieldCheck,
  Signal,
  Waypoints,
} from "lucide-react";
import { MetricCard } from "./components/MetricCard";
import { SimulationControls } from "./components/SimulationControls";
import { View1Topology } from "./components/View1Topology";
import { View2Dijkstra } from "./components/View2Dijkstra";
import { View3Failover } from "./components/View3Failover";
import { View4Congestion } from "./components/View4Congestion";
import { VerificationSuite } from "./components/VerificationSuite";
import { useNetworkSimulation } from "./hooks/useNetworkSimulation";

const View5Tradeoffs = lazy(() =>
  import("./components/View5Tradeoffs").then((module) => ({
    default: module.View5Tradeoffs,
  })),
);
const View6Diagnostics = lazy(() =>
  import("./components/View6Diagnostics").then((module) => ({
    default: module.View6Diagnostics,
  })),
);

function App() {
  const {
    nodes,
    edges,
    packets,
    simulationState: simulation,
    history,
    timeline,
    generationError,
    speed,
    sourceId,
    destId,
    togglePlay,
    stepSimulation,
    resetSimulation,
    cutEdge,
    setTrafficRate,
    setEdgeFlowRate,
    setSpeed,
    setSourceDest,
    setRoutingAlgorithm,
    disconnectDestination,
    restoreNetwork,
  } = useNetworkSimulation();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("n4");
  const selectedNode = nodes.find((node) => node.id === selectedNodeId);

  return (
    <div className="app-shell min-h-screen text-slate-200">
      <aside className="sidebar">
        <a className="brand-lockup" href="#" aria-label="Meshline home">
          <span className="brand-mark"><Waypoints size={21} strokeWidth={1.8} /></span>
          <span className="brand-name">meshline<span>.</span></span>
        </a>

        <div className="workspace-switcher">
          <div className="workspace-avatar">N</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-slate-200">Network Lab</p>
            <p className="mt-0.5 text-[10px] text-slate-500">Personal workspace</p>
          </div>
          <ChevronRight size={14} className="rotate-90 text-slate-600" />
        </div>

        <p className="nav-heading">WORKSPACE</p>
        <nav className="space-y-1" aria-label="Main navigation">
          <a href="#overview" className="nav-item"><Gauge size={16} />Overview</a>
          <a href="#topology" className="nav-item nav-item-active"><Waypoints size={16} />Topology<span className="nav-count">07</span></a>
          <a href="#traffic" className="nav-item"><Activity size={16} />Traffic flows</a>
          <a href="#routing" className="nav-item"><GitBranch size={16} />Routing lab</a>
        </nav>

        <p className="nav-heading mt-8">SYSTEM</p>
        <nav className="space-y-1" aria-label="System navigation">
          <a href="#health" className="nav-item"><ShieldCheck size={16} />Health checks<span className="health-indicator" /></a>
          <a href="#settings" className="nav-item"><Settings2 size={16} />Settings</a>
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="flex items-center gap-2 text-slate-300"><CircleHelp size={15} /><span className="text-xs font-medium">Need a hand?</span></div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">Explore the docs to get more from your network lab.</p>
            <button className="mt-3 text-[11px] font-medium text-blue-300 hover:text-blue-200">Read documentation <span aria-hidden="true">↗</span></button>
          </div>
          <div className="profile-row">
            <div className="profile-avatar">SC</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-slate-300">Sam Carter</p>
              <p className="text-[10px] text-slate-600">Network engineer</p>
            </div>
            <Command size={14} className="text-slate-600" />
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Network Lab</span><ChevronRight size={13} /><span className="text-slate-300">Topology</span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 text-[11px] text-slate-500 sm:flex"><span className="live-dot" /> All systems operational</span>
            <button className="icon-button ml-1" aria-label="Notifications"><Bell size={16} /><span className="notification-dot" /></button>
            <div className="topbar-divider" />
            <button className="icon-button" aria-label="Export simulation data"><ArrowDownToLine size={16} /></button>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-blue-300">
                <Radio size={13} /> LIVE ENVIRONMENT
              </div>
              <h1 className="mt-2 text-[27px] font-semibold tracking-tight text-white">Network topology</h1>
              <p className="mt-1 text-sm text-slate-500">Monitor, simulate, and optimize your network in real time.</p>
            </div>
            <div className="flex items-center gap-2">
              <button className="secondary-button hidden sm:flex"><Clock3 size={14} /> Last 15 min</button>
              <button className="export-button"><ArrowDownToLine size={14} /> Export</button>
            </div>
          </section>

          <section className="metric-grid" aria-label="Network metrics">
            <MetricCard label="Network uptime" value="99.98" unit="%" change="0.02%" icon={Signal} iconClassName="icon-green" />
            <MetricCard label="Avg. latency" value="24.8" unit="ms" change="8.4%" icon={Clock3} iconClassName="icon-blue" />
            <MetricCard label="Packet loss" value="0.12" unit="%" change="0.03%" positive={false} icon={Activity} iconClassName="icon-amber" />
            <MetricCard label="Throughput" value="842" unit="Mbps" change="12.6%" positive={false} icon={Cpu} iconClassName="icon-violet" />
          </section>

          <section className="dashboard-grid" id="topology">
            <View1Topology
              nodes={nodes}
              edges={edges}
              packets={packets}
              sourceId={sourceId}
              destId={destId}
              onSourceDestChange={setSourceDest}
              onSelectNode={setSelectedNodeId}
            />
            <div className="flex flex-col gap-4">
              <SimulationControls
                simulation={simulation}
                nodes={nodes}
                speed={speed}
                sourceId={sourceId}
                destId={destId}
                onToggleRunning={togglePlay}
                onStep={stepSimulation}
                onReset={resetSimulation}
                onTrafficRateChange={setTrafficRate}
                onSpeedChange={setSpeed}
                onSourceDestChange={setSourceDest}
                onAlgorithmChange={setRoutingAlgorithm}
              />

              <section className="panel p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="section-icon section-icon-amber"><Activity size={15} /></div>
                    <h2 className="text-sm font-semibold text-slate-100">Node inspector</h2>
                  </div>
                  <button className="text-[10px] font-medium text-blue-300 hover:text-blue-200">Details <ChevronRight size={12} className="inline" /></button>
                </div>
                {selectedNode ? (
                  <>
                    <div className="mt-4 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-200">{selectedNode.label}</p>
                        <p className="mt-1 font-mono text-[10px] text-slate-600">NODE / {selectedNode.id.toUpperCase()}</p>
                      </div>
                      <span className={`node-status ${selectedNode.status === "active" ? "text-mint" : selectedNode.status === "degraded" ? "text-amber" : "text-coral"}`}>
                        <span className={`legend-dot ${selectedNode.status === "active" ? "bg-mint" : selectedNode.status === "degraded" ? "bg-amber" : "bg-coral"}`} />{selectedNode.status}
                      </span>
                    </div>
                    <div className="mt-4">
                      <div className="mb-2 flex justify-between text-[11px]"><span className="text-slate-500">Queue utilization</span><span className="font-mono text-slate-300">{selectedNode.queueSize}<span className="text-slate-600"> / {selectedNode.maxQueue}</span></span></div>
                      <div className="queue-track"><div className={`queue-fill ${selectedNode.status === "degraded" ? "bg-amber" : "bg-mint"}`} style={{ width: `${(selectedNode.queueSize / selectedNode.maxQueue) * 100}%` }} /></div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/[0.06] pt-3">
                      <div><p className="text-[10px] text-slate-600">POSITION</p><p className="mt-1 font-mono text-xs text-slate-300">{selectedNode.x}, {selectedNode.y}</p></div>
                      <div><p className="text-[10px] text-slate-600">PACKET LIMIT</p><p className="mt-1 font-mono text-xs text-slate-300">{selectedNode.maxQueue} pkt</p></div>
                    </div>
                  </>
                ) : (
                  <p className="mt-4 text-xs text-slate-500">Select a node on the topology map to inspect it.</p>
                )}
              </section>
            </div>
          </section>

          <section className="panel mb-7 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
              <div className="flex items-center gap-2">
                <div className="section-icon section-icon-blue"><Clock3 size={15} /></div>
                <h2 className="text-sm font-semibold text-slate-100">Simulation history</h2>
              </div>
              <span className="text-[10px] text-slate-600">{history.length} recent events</span>
            </div>
            <div className="divide-y divide-white/[0.04]">
              {history.length === 0 ? (
                <p className="px-5 py-4 text-xs text-slate-500">Start the simulation or cut a link to see events here.</p>
              ) : history.slice(-5).reverse().map((entry) => (
                <div key={entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5">
                  <span className="font-mono text-[10px] text-slate-600">T+{String(entry.timeStep).padStart(4, "0")}</span>
                  <span className={`text-[9px] font-semibold uppercase ${entry.kind === "drop" ? "text-coral" : entry.kind === "reroute" ? "text-amber" : entry.kind === "delivery" ? "text-mint" : "text-blue-300"}`}>{entry.kind}</span>
                  <span className="text-[11px] text-slate-400">{entry.message}</span>
                  {entry.packetLoss !== undefined && <span className="ml-auto font-mono text-[10px] text-coral">loss {entry.packetLoss.toFixed(2)}%</span>}
                </div>
              ))}
            </div>
          </section>
          <View2Dijkstra nodes={nodes} edges={edges} sourceId={sourceId} destId={destId} />
          <View3Failover nodes={nodes} edges={edges} packets={packets} onCutEdge={cutEdge} />
          <View4Congestion
            nodes={nodes}
            edges={edges}
            history={history}
            onSetEdgeFlowRate={setEdgeFlowRate}
          />
          <Suspense fallback={<section className="panel mb-4 p-5 text-xs text-slate-500">Loading analytics views…</section>}>
            <View5Tradeoffs timeline={timeline} />
            <View6Diagnostics
              nodes={nodes}
              edges={edges}
              timeline={timeline}
              timeStep={simulation.timeStep}
            />
          </Suspense>
          <VerificationSuite
            nodes={nodes}
            edges={edges}
            sourceId={sourceId}
            destId={destId}
            generationError={generationError}
            onDisconnectDestination={disconnectDestination}
            onRestoreNetwork={restoreNetwork}
          />
          <footer className="flex items-center justify-between pb-6 text-[10px] text-slate-600">
            <span>Meshline Network Simulator <span className="mx-1 text-slate-700">·</span> v0.1.0</span>
            <span>Last synced just now <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-mint" /></span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
