import type { Flow, Link, RouterNode, Scenario, ScenarioEvent, Topology } from "../types/model";

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isNonEmptyString = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/** Canonical key for an undirected endpoint pair. */
export function undirectedKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function validateNodes(nodes: RouterNode[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  nodes.forEach((n, i) => {
    if (!isNonEmptyString(n?.id)) errors.push(`node[${i}]: missing id`);
    else if (seen.has(n.id)) errors.push(`node ${n.id}: duplicate id`);
    else seen.add(n.id);
    if (!isFiniteNumber(n?.x) || !isFiniteNumber(n?.y)) errors.push(`node ${n?.id ?? i}: x/y must be finite numbers`);
    if (!["verified", "approximate", "synthetic"].includes(n?.locationStatus)) {
      errors.push(`node ${n?.id ?? i}: invalid locationStatus`);
    }
  });
  return errors;
}

export function validateLinks(links: Link[], nodeIds: Set<string>): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const pairs = new Set<string>();
  links.forEach((l, i) => {
    const name = isNonEmptyString(l?.id) ? `link ${l.id}` : `link[${i}]`;
    if (!isNonEmptyString(l?.id)) errors.push(`${name}: missing id`);
    else if (ids.has(l.id)) errors.push(`${name}: duplicate id`);
    else ids.add(l.id);

    if (!isNonEmptyString(l?.source) || !nodeIds.has(l.source)) errors.push(`${name}: missing or unknown source endpoint "${l?.source}"`);
    if (!isNonEmptyString(l?.target) || !nodeIds.has(l.target)) errors.push(`${name}: missing or unknown target endpoint "${l?.target}"`);
    if (l?.source === l?.target) errors.push(`${name}: self-loop not allowed`);
    if (isNonEmptyString(l?.source) && isNonEmptyString(l?.target)) {
      const key = undirectedKey(l.source, l.target);
      if (pairs.has(key)) errors.push(`${name}: duplicate undirected link ${l.source}–${l.target}`);
      pairs.add(key);
    }

    if (!isFiniteNumber(l?.cost)) errors.push(`${name}: cost must be a finite number (got ${l?.cost})`);
    else if (l.cost < 0) errors.push(`${name}: cost must be ≥ 0 (got ${l.cost})`);

    if (l?.status !== "up" && l?.status !== "down") errors.push(`${name}: status must be "up" or "down"`);
    const bw = l?.bandwidthMbps;
    if (!isFiniteNumber(bw) || bw < 0) {
      errors.push(`${name}: bandwidthMbps must be a finite number > 0 (got ${bw})`);
    } else if (bw === 0 && l.status === "up") {
      errors.push(`${name}: active link has zero capacity`);
    }
    if (l?.distanceKm !== undefined && (!isFiniteNumber(l.distanceKm) || l.distanceKm < 0)) {
      errors.push(`${name}: distanceKm must be a finite number ≥ 0 when present`);
    }
    if (!Number.isInteger(l?.bufferCapacity) || l.bufferCapacity < 1) {
      errors.push(`${name}: bufferCapacity K must be an integer ≥ 1 (got ${l?.bufferCapacity})`);
    }
    if (l?.sourceTag !== "synthetic" && l?.sourceTag !== "topology-zoo") errors.push(`${name}: invalid sourceTag`);
  });
  return errors;
}

export function validateTopology(t: Pick<Topology, "nodes" | "links">): ValidationResult {
  const errors = validateNodes(t.nodes);
  const nodeIds = new Set(t.nodes.filter((n) => isNonEmptyString(n?.id)).map((n) => n.id));
  errors.push(...validateLinks(t.links, nodeIds));
  return { ok: errors.length === 0, errors };
}

export function validateFlows(flows: Flow[], nodeIds: Set<string>): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  flows.forEach((f, i) => {
    const name = isNonEmptyString(f?.id) ? `flow ${f.id}` : `flow[${i}]`;
    if (!isNonEmptyString(f?.id)) errors.push(`${name}: missing id`);
    else if (ids.has(f.id)) errors.push(`${name}: duplicate id`);
    else ids.add(f.id);
    if (!nodeIds.has(f?.source)) errors.push(`${name}: unknown source "${f?.source}"`);
    if (!nodeIds.has(f?.destination)) errors.push(`${name}: unknown destination "${f?.destination}"`);
    if (f?.source === f?.destination) errors.push(`${name}: source equals destination`);
    if (!isFiniteNumber(f?.ratePps) || f.ratePps < 0) errors.push(`${name}: ratePps must be finite and ≥ 0`);
    if (!isFiniteNumber(f?.startSec) || !isFiniteNumber(f?.endSec) || f.startSec < 0 || f.endSec <= f.startSec) {
      errors.push(`${name}: malformed time range [${f?.startSec}, ${f?.endSec})`);
    }
  });
  return errors;
}

export function validateEvents(events: ScenarioEvent[], linkIds: Set<string>, flowIds: Set<string>, durationSec: number): string[] {
  const errors: string[] = [];
  events.forEach((e, i) => {
    const name = `event[${i}] ${e?.type ?? "?"}@${e?.time ?? "?"}`;
    if (!isFiniteNumber(e?.time) || e.time < 0 || e.time > durationSec) errors.push(`${name}: time must be within [0, ${durationSec}]`);
    if (!isFiniteNumber(e?.seed)) errors.push(`${name}: seed must be finite`);
    switch (e?.type) {
      case "surge":
        if (!flowIds.has(e.target)) errors.push(`${name}: unknown flow "${e.target}"`);
        if (!isFiniteNumber(e.value) || e.value < 0) errors.push(`${name}: surge value must be a finite rate ≥ 0`);
        break;
      case "link_cut":
      case "link_recover":
        if (!linkIds.has(e.target)) errors.push(`${name}: unknown link "${e.target}"`);
        break;
      case "weight_change":
        if (!linkIds.has(e.target)) errors.push(`${name}: unknown link "${e.target}"`);
        if (!isFiniteNumber(e.value) || e.value < 0) errors.push(`${name}: weight must be finite and ≥ 0`);
        break;
      default:
        errors.push(`${name}: unknown event type`);
    }
  });
  return errors;
}

export function validateScenario(s: Scenario, t: Topology): ValidationResult {
  const nodeIds = new Set(t.nodes.map((n) => n.id));
  const errors: string[] = [];
  if (s.topologyId !== t.id) errors.push(`scenario ${s.id}: topology mismatch`);
  if (!isFiniteNumber(s.durationSec) || s.durationSec <= 0) errors.push(`scenario ${s.id}: duration must be > 0`);
  errors.push(...validateFlows(s.flows, nodeIds));
  errors.push(
    ...validateEvents(
      s.events,
      new Set(t.links.map((l) => l.id)),
      new Set(s.flows.map((f) => f.id)),
      s.durationSec,
    ),
  );
  return { ok: errors.length === 0, errors };
}

/**
 * Normalize raw (possibly user-supplied) link records: trims ids, coerces
 * numeric strings, fills defaults. Validation must still be run afterwards.
 */
export function normalizeLink(raw: Record<string, unknown>): Link {
  const num = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? Number(v) : (v as number));
  return {
    id: String(raw.id ?? "").trim(),
    source: String(raw.source ?? "").trim(),
    target: String(raw.target ?? "").trim(),
    cost: num(raw.cost),
    bandwidthMbps: num(raw.bandwidthMbps),
    distanceKm: raw.distanceKm === undefined || raw.distanceKm === null || raw.distanceKm === "" ? undefined : num(raw.distanceKm),
    bufferCapacity: num(raw.bufferCapacity ?? 50),
    status: raw.status === "down" ? "down" : "up",
    sourceTag: raw.sourceTag === "topology-zoo" ? "topology-zoo" : "synthetic",
  };
}

/** Throws with all messages if invalid. */
export function assertValidTopology(t: Topology): Topology {
  const r = validateTopology(t);
  if (!r.ok) throw new Error(`Invalid topology ${t.id}:\n${r.errors.join("\n")}`);
  return t;
}
