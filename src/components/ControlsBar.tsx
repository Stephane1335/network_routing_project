import { Camera, Pause, Play, RotateCcw, SkipBack, SkipForward, Wind } from "lucide-react";
import { scenariosFor, TOPOLOGIES } from "../data/presets";
import { actions, useApp, useSim } from "../state/hooks";
import { SPEEDS } from "../state/store";
import { ALGORITHMS, ALGORITHM_LABELS, type Algorithm } from "../types/model";
import { ProvenanceBadge } from "./ui";

const MARKER_COLOR: Record<string, string> = {
  surge: "#fbb315",
  link_cut: "#dc3c3d",
  link_recover: "#0aac23",
  weight_change: "#9fb0bc",
  adaptive: "#00a888",
};

export function ControlsBar() {
  const { run, topology, scenario, t, epoch } = useSim();
  const s = useApp((x) => x);
  const a = actions();
  const nodes = topology.nodes;
  const frozen = s.frozenBeforeSnapshot;

  const toggleFreeze = () => {
    if (frozen) a.freezeBefore(null);
    else
      a.freezeBefore({
        time: t,
        algorithm: s.algorithm,
        topologyId: topology.id,
        scenarioId: scenario.id,
        linkUp: epoch.linkUp,
        weights: epoch.weights,
        label: `t = ${t.toFixed(1)} s (${epoch.cause})`,
      });
  };

  return (
    <div className="controls-bar" role="region" aria-label="Global simulation controls">
      <div className="controls-row">
        <label className="ctl">
          <span>Topology</span>
          <select value={s.topology} onChange={(e) => a.setTopology(e.target.value)}>
            {TOPOLOGIES.map((tp) => (
              <option key={tp.id} value={tp.id}>{tp.name}</option>
            ))}
          </select>
        </label>
        <label className="ctl">
          <span>Scenario</span>
          <select value={s.scenario} onChange={(e) => a.setScenario(e.target.value)}>
            {scenariosFor(s.topology).map((sc) => (
              <option key={sc.id} value={sc.id}>{sc.name}</option>
            ))}
          </select>
        </label>
        <label className="ctl ctl-narrow">
          <span>Source</span>
          <select value={s.source} onChange={(e) => a.setSource(e.target.value)}>
            {nodes.map((n) => <option key={n.id} value={n.id}>{n.id}</option>)}
          </select>
        </label>
        <label className="ctl ctl-narrow">
          <span>Destination</span>
          <select value={s.destination} onChange={(e) => a.setDestination(e.target.value)}>
            {nodes.map((n) => <option key={n.id} value={n.id}>{n.id}</option>)}
          </select>
        </label>
        <label className="ctl">
          <span>Algorithm</span>
          <select value={s.algorithm} onChange={(e) => a.setAlgorithm(e.target.value as Algorithm)}>
            {ALGORITHMS.map((al) => <option key={al} value={al}>{ALGORITHM_LABELS[al]}</option>)}
          </select>
        </label>
        <label className="ctl ctl-narrow">
          <span>Seed</span>
          <input
            type="number"
            min={0}
            step={1}
            value={s.seed}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isInteger(v) && v >= 0) a.setSeed(v);
            }}
          />
        </label>
        <div className="ml-auto flex items-end">
          <ProvenanceBadge topology={topology} />
        </div>
      </div>

      <div className="controls-row items-center">
        <div className="flex items-center gap-1.5" role="group" aria-label="Playback">
          <button className="btn" onClick={() => a.stepBack()} aria-label="Step back 0.5 s (Left arrow)" title="Step back (←)"><SkipBack size={15} /></button>
          <button className="btn btn-primary" onClick={() => a.togglePlay()} aria-label={s.playbackState === "playing" ? "Pause (Space)" : "Play (Space)"} title="Play / Pause (Space)">
            {s.playbackState === "playing" ? <Pause size={15} /> : <Play size={15} />}
            <span>{s.playbackState === "playing" ? "Pause" : "Play"}</span>
          </button>
          <button className="btn" onClick={() => a.step()} aria-label="Step forward 0.5 s (Right arrow)" title="Step (→)"><SkipForward size={15} /></button>
          <button className="btn" onClick={() => a.reset()} aria-label="Reset to t = 0 (R)" title="Reset (R)"><RotateCcw size={15} /><span>Reset</span></button>
          <label className="ctl ctl-inline">
            <span>Speed</span>
            <select value={s.speed} onChange={(e) => a.setSpeed(Number(e.target.value))} aria-label="Playback speed">
              {SPEEDS.map((v) => <option key={v} value={v}>{v}× sim-s per s</option>)}
            </select>
          </label>
        </div>

        <div className="scrubber">
          <div className="scrub-track" aria-hidden="true">
            {run.markers.filter((m) => m.type !== "adaptive").map((m, i) => (
              <span key={i} className="scrub-marker" style={{ left: `${(m.time / scenario.durationSec) * 100}%`, background: MARKER_COLOR[m.type] }} title={`${m.time} s: ${m.label}`} />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={scenario.durationSec}
            step={0.5}
            value={t}
            onChange={(e) => a.setTime(Number(e.target.value))}
            aria-label="Simulation time in seconds"
            aria-valuetext={`${t.toFixed(1)} seconds`}
          />
        </div>
        <output className="clock" aria-live="off">
          t = <b>{t.toFixed(1)}</b> / {scenario.durationSec} s
        </output>

        <button className={`btn ${s.reducedMotion ? "btn-on" : ""}`} aria-pressed={s.reducedMotion} onClick={() => a.setReducedMotion(!s.reducedMotion)} title="Reduced motion (M)">
          <Wind size={15} /><span>Reduced motion</span>
        </button>
        <button className={`btn ${frozen ? "btn-on" : ""}`} aria-pressed={!!frozen} onClick={toggleFreeze} title="Freeze the current routing state as the 'before' snapshot (F)">
          <Camera size={15} /><span>{frozen ? `Before frozen @ ${frozen.time.toFixed(1)} s` : "Freeze before"}</span>
        </button>
      </div>
      <p className="kbd-help">
        Keys: <kbd>Space</kbd> play/pause · <kbd>←</kbd>/<kbd>→</kbd> step 0.5 s · <kbd>R</kbd> reset · <kbd>M</kbd> reduced motion · <kbd>F</kbd> freeze before · <kbd>1</kbd>–<kbd>4</kbd> story stages.
        Event markers: <i className="kd" style={{ background: MARKER_COLOR.surge }} /> surge <i className="kd" style={{ background: MARKER_COLOR.link_cut }} /> link cut <i className="kd" style={{ background: MARKER_COLOR.link_recover }} /> recovery
      </p>
    </div>
  );
}
