import { useEffect } from "react";
import { Waypoints } from "lucide-react";
import { ControlsBar } from "./components/ControlsBar";
import { View01Topology } from "./components/views/View01Topology";
import { View02Narrative } from "./components/views/View02Narrative";
import { View03Trace } from "./components/views/View03Trace";
import { View04RouteCost } from "./components/views/View04RouteCost";
import { View05Matrix } from "./components/views/View05Matrix";
import { View06Queues } from "./components/views/View06Queues";
import { View07Timelines } from "./components/views/View07Timelines";
import { View08Convergence } from "./components/views/View08Convergence";
import { View09Policy } from "./components/views/View09Policy";
import { appStore, useApp, useSim } from "./state/hooks";

/** Drives the shared clock while playing. Simulation results are precomputed, so this only scrubs. */
function usePlaybackLoop() {
  const playing = useApp((s) => s.playbackState === "playing");
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const frame = (now: number) => {
      acc += (now - last) / 1000;
      last = now;
      // Publish at ~12 Hz: every view re-renders on a time change.
      if (acc >= 0.08) {
        appStore.getState().tick(acc);
        acc = 0;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
}

function useKeyboardShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.closest("input, select, textarea, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey)) return;
      const s = appStore.getState();
      switch (e.key) {
        case " ":
          if (el?.closest("button, [role=button]")) return; // let focused buttons activate normally
          e.preventDefault();
          s.togglePlay();
          break;
        case "ArrowRight":
          e.preventDefault();
          s.step();
          break;
        case "ArrowLeft":
          e.preventDefault();
          s.stepBack();
          break;
        case "r":
        case "R":
          s.reset();
          break;
        case "m":
        case "M":
          s.setReducedMotion(!s.reducedMotion);
          break;
        case "f":
        case "F":
          document.querySelector<HTMLButtonElement>("[title^='Freeze the current']")?.click();
          break;
        case "1":
        case "2":
        case "3":
        case "4":
          s.goToStage(Number(e.key) - 1);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function ModelNotes() {
  const { topology } = useSim();
  return (
    <section className="panel notes" aria-labelledby="notes-title">
      <h2 id="notes-title" className="panel-title">Model assumptions & provenance</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <ul>
          <li>Packets are a fixed 1500 B (12 000 bit). Service rate μ<sub>e</sub> = 10⁶·b<sub>e</sub> / 12 000 pkt/s. Utilization ρ = λ/μ is shown unclipped.</li>
          <li>Each direction of a link is a FIFO M/M/1/K queue with seeded exponential inter-arrival and service times. K counts the packet in service. Arrivals at n = K are blocked.</li>
          <li>Propagation delay uses d<sub>e</sub> / 200 km·ms⁻¹ only for verified distances. Otherwise a labeled synthetic per-link value applies. Screen geometry is never used.</li>
          <li>Loss = Σ dropped / Σ attempted (N/A when nothing was attempted). P50/P95 come from delivered-packet samples. Infinite-buffer formulas are never applied when λ ≥ μ.</li>
          <li>Routing runs hop by hop on destination-rooted shortest-path trees over G<sub>t</sub> = (V, E<sub>t</sub>). Data-plane tables switch at the event instant. Control-plane convergence is reported in modeled rounds and messages only.</li>
          <li>Adaptive heuristic (experimental): every 2 s, w<sub>e</sub> = c<sub>e</sub>·(1 + 4·n̄/K) using the mean occupancy over the interval. It is adopted only if the multiplier changes by more than 0.5 (hysteresis).</li>
        </ul>
        <div>
          <p className="mb-1 font-semibold">{topology.name}</p>
          <ul>{topology.provenanceNotes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}

export default function App() {
  usePlaybackLoop();
  useKeyboardShortcuts();
  useEffect(() => {
    const s = appStore.getState();
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (mq?.matches) s.setReducedMotion(true);
    // Shareable deep links: ?scenario=lab6-story&algo=adaptive&seed=42&t=42&stage=3
    const q = new URLSearchParams(window.location.search);
    try {
      if (q.get("scenario")) s.setScenario(q.get("scenario")!);
    } catch {
      /* unknown scenario id: keep the default */
    }
    const algo = q.get("algo");
    if (algo === "dijkstra" || algo === "bellman-ford" || algo === "adaptive") s.setAlgorithm(algo);
    if (q.get("seed")) s.setSeed(Number(q.get("seed")));
    if (q.get("stage")) s.goToStage(Number(q.get("stage")) - 1);
    else if (q.get("t")) s.setTime(Number(q.get("t")));
    if (q.get("motion") === "reduced") s.setReducedMotion(true);
  }, []);

  return (
    <div className="app-shell min-h-screen">
      <a href="#view-01" className="skip-link">Skip to views</a>
      <header className="app-header">
        <div className="flex items-center gap-3">
          <span className="brand-mark" aria-hidden="true"><Waypoints size={20} strokeWidth={1.8} /></span>
          <div>
            <h1 className="app-title">Network Routing & Resilience</h1>
            <p className="app-sub">Visualizing congestion and failure recovery · CPS 5745 Data Visualization · Meshline × Packet Path Lab</p>
          </div>
        </div>
      </header>
      <ControlsBar />
      <main className="views-grid">
        <View01Topology />
        <View02Narrative />
        <View03Trace />
        <View04RouteCost />
        <View05Matrix />
        <View06Queues />
        <View07Timelines />
        <View08Convergence />
        <View09Policy />
        <ModelNotes />
      </main>
      <footer className="app-footer">Deterministic seeded simulation · runs entirely in your browser · no login required.</footer>
    </div>
  );
}
