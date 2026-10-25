import type { AlgorithmStep, Edge, Node } from "../types/network";

/** Queue-dependent latency added at full queue utilization, in milliseconds. */
export const DYNAMIC_COST_ALPHA = 10;

/** Result of calculating a route and its animation-ready algorithm trace. */
export interface RoutingResult {
  /** Ordered node IDs for the best route, or null when none can be computed. */
  path: string[] | null;
  /** Total dynamic link cost for the route, or Infinity when no route exists. */
  cost: number;
  /** Algorithm states in the order they were evaluated. */
  steps: AlgorithmStep[];
  /** True only when the requested endpoints cannot be connected. */
  unreachable: boolean;
  /** Explanation for an unreachable route or an algorithm limitation. */
  error: string | null;
}

/**
 * Calculate the queue-adjusted latency of a link:
 * `baseCost + alpha * (queueSize / maxQueue)`.
 *
 * Invalid queue readings are treated as zero. A non-positive queue capacity
 * has no meaningful utilization ratio, so it contributes no extra cost.
 * Optional parameters allow callers to tune the penalty and queue capacity.
 */
export function computeDynamicLinkCost(
  edge: Edge,
  queueSize: number,
  maxQueue = 100,
  alpha = DYNAMIC_COST_ALPHA,
): number {
  if (!Number.isFinite(edge.baseCost)) return Number.POSITIVE_INFINITY;

  const safeQueueSize = Number.isFinite(queueSize) ? Math.max(0, queueSize) : 0;
  const safeMaxQueue = Number.isFinite(maxQueue) ? maxQueue : 0;
  const safeAlpha = Number.isFinite(alpha) && alpha >= 0 ? alpha : 0;
  const utilization =
    safeMaxQueue > 0 ? safeQueueSize / safeMaxQueue : 0;
  const cost = edge.baseCost + safeAlpha * utilization;

  return Number.isFinite(cost) ? cost : Number.POSITIVE_INFINITY;
}

/**
 * Calculate packet loss as a percentage when queue occupancy exceeds capacity.
 * Zero or invalid queue readings return zero rather than dividing by zero.
 */
export function computePacketLoss(queueSize: number, maxQueue: number): number {
  if (!Number.isFinite(queueSize) || queueSize <= 0) return 0;
  if (!Number.isFinite(maxQueue) || maxQueue < 0) return 0;
  if (maxQueue === 0) return 100;

  return (Math.max(0, (queueSize - maxQueue) / queueSize) * 100);
}

interface UsableEdge {
  edge: Edge;
  cost: number;
}

function getUsableEdges(nodes: Node[], edges: Edge[]): UsableEdge[] {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));

  return edges.flatMap((edge) => {
    const source = nodesById.get(edge.source);
    const target = nodesById.get(edge.target);
    if (
      edge.status === "severed" ||
      !source ||
      !target ||
      source.status === "failed" ||
      target.status === "failed"
    ) {
      return [];
    }

    const cost = computeDynamicLinkCost(edge, source.queueSize, source.maxQueue);
    return Number.isFinite(cost) ? [{ edge, cost }] : [];
  });
}

function createDistanceSnapshot(
  distances: Map<string, number>,
): Record<string, number> {
  return Object.fromEntries(
    [...distances].filter(([, distance]) => Number.isFinite(distance)),
  );
}

function createResult(
  path: string[] | null,
  cost: number,
  steps: AlgorithmStep[],
  unreachable: boolean,
  error: string | null,
): RoutingResult {
  return { path, cost, steps, unreachable, error };
}

function createUnreachableResult(
  sourceId: string,
  destId: string,
  steps: AlgorithmStep[] = [],
): RoutingResult {
  const error = `No available route from "${sourceId}" to "${destId}".`;
  steps.push({
    stepNumber: steps.length + 1,
    visitedNodes: [],
    currentShortestPaths: {},
    activeEdge: null,
    explanation: error,
  });
  return createResult(null, Number.POSITIVE_INFINITY, steps, true, error);
}

function reconstructPath(
  previousNodes: Map<string, string>,
  sourceId: string,
  destId: string,
): string[] | null {
  const path = [destId];
  const visited = new Set(path);
  let current = destId;

  while (current !== sourceId) {
    const previous = previousNodes.get(current);
    if (previous === undefined || visited.has(previous)) return null;
    path.push(previous);
    visited.add(previous);
    current = previous;
  }

  return path.reverse();
}

function validateEndpoints(
  nodes: Node[],
  sourceId: string,
  destId: string,
): string | null {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const source = nodesById.get(sourceId);
  const destination = nodesById.get(destId);

  if (!source) return `Source node "${sourceId}" does not exist.`;
  if (!destination) return `Destination node "${destId}" does not exist.`;
  if (source.status === "failed") return `Source node "${sourceId}" has failed.`;
  if (destination.status === "failed") {
    return `Destination node "${destId}" has failed.`;
  }
  return null;
}

/**
 * Find a minimum-cost route with Dijkstra's algorithm.
 *
 * Links are directed, severed links and failed nodes are excluded, and link
 * costs include source-node queue delay. If either endpoint is unavailable,
 * or no route connects them, the result has a null path, infinite cost, and
 * `unreachable: true`. Dijkstra rejects negative usable link costs.
 */
export function runDijkstra(
  nodes: Node[],
  edges: Edge[],
  sourceId: string,
  destId: string,
): RoutingResult {
  const endpointError = validateEndpoints(nodes, sourceId, destId);
  if (endpointError) {
    return createResult(null, Number.POSITIVE_INFINITY, [], true, endpointError);
  }

  const usableEdges = getUsableEdges(nodes, edges);
  if (usableEdges.some(({ cost }) => cost < 0)) {
    const error = "Dijkstra's algorithm requires non-negative link costs.";
    return createResult(null, Number.POSITIVE_INFINITY, [], false, error);
  }

  const outgoing = new Map<string, UsableEdge[]>();
  for (const usableEdge of usableEdges) {
    const from = outgoing.get(usableEdge.edge.source) ?? [];
    from.push(usableEdge);
    outgoing.set(usableEdge.edge.source, from);
  }

  const distances = new Map(nodes.map((node) => [node.id, Number.POSITIVE_INFINITY]));
  const previousNodes = new Map<string, string>();
  const visited = new Set<string>();
  const steps: AlgorithmStep[] = [];
  distances.set(sourceId, 0);
  steps.push({
    stepNumber: 1,
    visitedNodes: [],
    currentShortestPaths: createDistanceSnapshot(distances),
    activeEdge: null,
    explanation: `Initialize the distance to "${sourceId}" as 0 ms.`,
  });

  while (visited.size < nodes.length) {
    let currentNodeId: string | null = null;
    let currentDistance = Number.POSITIVE_INFINITY;
    for (const [nodeId, distance] of distances) {
      if (!visited.has(nodeId) && distance < currentDistance) {
        currentNodeId = nodeId;
        currentDistance = distance;
      }
    }

    if (currentNodeId === null) break;
    visited.add(currentNodeId);

    if (currentNodeId === destId) {
      steps.push({
        stepNumber: steps.length + 1,
        visitedNodes: [...visited],
        currentShortestPaths: createDistanceSnapshot(distances),
        activeEdge: null,
        explanation: `Destination "${destId}" is finalized at ${currentDistance} ms.`,
      });
      break;
    }

    for (const { edge, cost } of outgoing.get(currentNodeId) ?? []) {
      if (visited.has(edge.target)) continue;
      const candidateDistance = currentDistance + cost;
      if (!Number.isFinite(candidateDistance)) continue;

      const improved = candidateDistance < (distances.get(edge.target) ?? Infinity);
      if (improved) {
        distances.set(edge.target, candidateDistance);
        previousNodes.set(edge.target, currentNodeId);
      }
      steps.push({
        stepNumber: steps.length + 1,
        visitedNodes: [...visited],
        currentShortestPaths: createDistanceSnapshot(distances),
        activeEdge: edge,
        explanation: improved
          ? `Update "${edge.target}" to ${candidateDistance} ms via "${currentNodeId}".`
          : `Keep the existing route to "${edge.target}"; this link costs ${cost} ms.`,
      });
    }
  }

  const cost = distances.get(destId) ?? Number.POSITIVE_INFINITY;
  if (!Number.isFinite(cost)) return createUnreachableResult(sourceId, destId, steps);

  const path = reconstructPath(previousNodes, sourceId, destId);
  if (!path) return createUnreachableResult(sourceId, destId, steps);
  return createResult(path, cost, steps, false, null);
}

/**
 * Find a minimum-cost route using Bellman–Ford edge relaxation.
 *
 * Unlike Dijkstra, this algorithm supports negative link costs. It reports an
 * error if a source-reachable negative cycle can also reach the destination,
 * since no finite minimum-cost route then exists.
 */
export function runBellmanFord(
  nodes: Node[],
  edges: Edge[],
  sourceId: string,
  destId: string,
): RoutingResult {
  const endpointError = validateEndpoints(nodes, sourceId, destId);
  if (endpointError) {
    return createResult(null, Number.POSITIVE_INFINITY, [], true, endpointError);
  }

  const usableEdges = getUsableEdges(nodes, edges);
  const distances = new Map(nodes.map((node) => [node.id, Number.POSITIVE_INFINITY]));
  const previousNodes = new Map<string, string>();
  const steps: AlgorithmStep[] = [];
  const visited = new Set<string>();
  distances.set(sourceId, 0);
  steps.push({
    stepNumber: 1,
    visitedNodes: [],
    currentShortestPaths: createDistanceSnapshot(distances),
    activeEdge: null,
    explanation: `Initialize the distance to "${sourceId}" as 0 ms.`,
  });

  for (let pass = 1; pass < nodes.length; pass += 1) {
    let updated = false;

    for (const { edge, cost } of usableEdges) {
      const sourceDistance = distances.get(edge.source) ?? Number.POSITIVE_INFINITY;
      if (!Number.isFinite(sourceDistance)) continue;

      visited.add(edge.source);
      const candidateDistance = sourceDistance + cost;
      if (!Number.isFinite(candidateDistance)) continue;

      const improved = candidateDistance < (distances.get(edge.target) ?? Infinity);
      if (improved) {
        distances.set(edge.target, candidateDistance);
        previousNodes.set(edge.target, edge.source);
        updated = true;
        visited.add(edge.target);
      }
      steps.push({
        stepNumber: steps.length + 1,
        visitedNodes: [...visited],
        currentShortestPaths: createDistanceSnapshot(distances),
        activeEdge: edge,
        explanation: improved
          ? `Pass ${pass}: update "${edge.target}" to ${candidateDistance} ms via "${edge.source}".`
          : `Pass ${pass}: no improvement to "${edge.target}" through "${edge.source}".`,
      });
    }

    if (!updated) {
      steps.push({
        stepNumber: steps.length + 1,
        visitedNodes: [...visited],
        currentShortestPaths: createDistanceSnapshot(distances),
        activeEdge: null,
        explanation: `Pass ${pass} made no updates; stop early.`,
      });
      break;
    }
  }

  const outgoingTargets = new Map<string, string[]>();
  for (const { edge } of usableEdges) {
    const targets = outgoingTargets.get(edge.source) ?? [];
    targets.push(edge.target);
    outgoingTargets.set(edge.source, targets);
  }

  const negativeCycleSeeds = new Set<string>();
  for (const { edge, cost } of usableEdges) {
    const sourceDistance = distances.get(edge.source) ?? Number.POSITIVE_INFINITY;
    const targetDistance = distances.get(edge.target) ?? Number.POSITIVE_INFINITY;
    const candidateDistance = sourceDistance + cost;
    if (
      Number.isFinite(sourceDistance) &&
      Number.isFinite(candidateDistance) &&
      candidateDistance < targetDistance
    ) {
      negativeCycleSeeds.add(edge.target);
    }
  }

  const affectedByNegativeCycle = new Set(negativeCycleSeeds);
  const queue = [...negativeCycleSeeds];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) continue;
    for (const next of outgoingTargets.get(current) ?? []) {
      if (!affectedByNegativeCycle.has(next)) {
        affectedByNegativeCycle.add(next);
        queue.push(next);
      }
    }
  }

  if (affectedByNegativeCycle.has(destId)) {
    const error = `A source-reachable negative cycle can reach "${destId}"; no finite shortest path exists.`;
    steps.push({
      stepNumber: steps.length + 1,
      visitedNodes: [...visited],
      currentShortestPaths: createDistanceSnapshot(distances),
      activeEdge: null,
      explanation: error,
    });
    return createResult(null, Number.POSITIVE_INFINITY, steps, false, error);
  }

  const cost = distances.get(destId) ?? Number.POSITIVE_INFINITY;
  if (!Number.isFinite(cost)) return createUnreachableResult(sourceId, destId, steps);

  const path = reconstructPath(previousNodes, sourceId, destId);
  if (!path) return createUnreachableResult(sourceId, destId, steps);
  return createResult(path, cost, steps, false, null);
}
