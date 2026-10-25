import { useCallback, useEffect, useRef, useState } from "react";
import {
  initialEdges,
  initialNodes,
  initialPackets,
  initialSimulation,
} from "../data/network";
import type { Edge, Node, Packet, SimulationMetrics, SimulationState } from "../types/network";
import {
  computeDynamicLinkCost,
  computePacketLoss,
  runBellmanFord,
  runDijkstra,
} from "../utils/routingEngine";

const HISTORY_LIMIT = 100;
const TIMELINE_LIMIT = 180;
const BASE_TICK_MS = 100;

export interface RoutingComparisonMetrics {
  minHopLatency: number;
  dynamicLatency: number;
  minHopCumulativeLatency: number;
  dynamicCumulativeLatency: number;
  minHopCumulativeLoss: number;
  dynamicCumulativeLoss: number;
}

export interface SimulationHistoryFrame {
  timeStep: number;
  recordedAt: number;
  nodes: Node[];
  edges: Edge[];
  metrics: SimulationMetrics;
  comparison: RoutingComparisonMetrics;
  throughputMbps: number;
}

export interface SimulationLogEntry {
  id: number;
  timeStep: number;
  kind: "info" | "delivery" | "drop" | "reroute" | "error";
  message: string;
  packetLoss?: number;
  nodeId?: string;
  edgeId?: string;
}

interface SimulationSnapshot {
  nodes: Node[];
  edges: Edge[];
  packets: Packet[];
  simulationState: SimulationState;
  history: SimulationLogEntry[];
  timeline: SimulationHistoryFrame[];
  generationError: string | null;
}

interface QueuedPacket {
  nodeId: string;
  arrivedAt: number;
}

export interface UseNetworkSimulationResult extends SimulationSnapshot {
  speed: number;
  sourceId: string;
  destId: string;
  togglePlay: () => void;
  stepSimulation: () => void;
  resetSimulation: () => void;
  cutEdge: (edgeId: string) => void;
  setTrafficRate: (rate: number) => void;
  setEdgeFlowRate: (edgeId: string, rate: number) => void;
  setSpeed: (speed: number) => void;
  setSourceDest: (source: string, dest: string) => void;
  setRoutingAlgorithm: (algorithm: SimulationState["routingAlgorithm"]) => void;
  disconnectDestination: (destId: string) => void;
  restoreNetwork: () => void;
}

function copyInitialSnapshot(): SimulationSnapshot {
  return {
    nodes: initialNodes.map((node) => ({ ...node })),
    edges: initialEdges.map((edge) => ({ ...edge })),
    packets: initialPackets.map((packet) => ({ ...packet, path: [...packet.path] })),
    simulationState: { ...initialSimulation, metrics: { ...initialSimulation.metrics } },
    history: [],
    timeline: [],
    generationError: null,
  };
}

function edgeCostForTargetQueue(edge: Edge, target: Node | undefined): number {
  return computeDynamicLinkCost(
    edge,
    target?.queueSize ?? 0,
    target?.maxQueue ?? 100,
  );
}

export function useNetworkSimulation(): UseNetworkSimulationResult {
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(copyInitialSnapshot);
  const snapshotRef = useRef(snapshot);
  const [speed, setSpeedState] = useState(1);
  const [sourceId, setSourceId] = useState("n1");
  const [destId, setDestId] = useState("n7");
  const queueByPacket = useRef(new Map<string, QueuedPacket>());
  const packetLatency = useRef(new Map<string, number>());
  const generatedFraction = useRef(0);
  const nextPacketId = useRef(1);
  const historyId = useRef(1);
  const appendHistoryFrame = useCallback(
    (current: SimulationSnapshot, elapsedSeconds: number): SimulationSnapshot => {
      const nodesById = new Map(current.nodes.map((node) => [node.id, node]));
      const dynamicRoute = runDijkstra(current.nodes, current.edges, sourceId, destId);
      const minHopNodes = current.nodes.map((node) => ({
        ...node,
        queueSize: 0,
        maxQueue: 0,
      }));
      const minHopEdges = current.edges.map((edge) => ({
        ...edge,
        baseCost: 1,
        currentCost: 1,
      }));
      const minHopRoute = runDijkstra(minHopNodes, minHopEdges, sourceId, destId);
      const routeLoss = (path: string[] | null): number => {
        if (!path) return 1;
        let survival = 1;
        for (let index = 0; index < path.length - 1; index += 1) {
          const edge = current.edges.find(
            (candidate) =>
              candidate.source === path[index] && candidate.target === path[index + 1],
          );
          const target = nodesById.get(path[index + 1]);
          const linkLoss =
            edge && edge.flowRate > edge.capacity && edge.flowRate > 0
              ? (edge.flowRate - edge.capacity) / edge.flowRate
              : 0;
          const queueLoss =
            target && target.queueSize > target.maxQueue && target.queueSize > 0
              ? (target.queueSize - target.maxQueue) / target.queueSize
              : 0;
          survival *= 1 - Math.max(linkLoss, queueLoss);
        }
        return 1 - survival;
      };
      const previous = current.timeline[current.timeline.length - 1]?.comparison;
      const trafficPackets = current.simulationState.trafficRate * elapsedSeconds;
      const comparison: RoutingComparisonMetrics = {
        minHopLatency: minHopRoute.cost,
        dynamicLatency: dynamicRoute.cost,
        minHopCumulativeLatency:
          (previous?.minHopCumulativeLatency ?? 0) +
          (Number.isFinite(minHopRoute.cost) ? minHopRoute.cost * trafficPackets : 0),
        dynamicCumulativeLatency:
          (previous?.dynamicCumulativeLatency ?? 0) +
          (Number.isFinite(dynamicRoute.cost) ? dynamicRoute.cost * trafficPackets : 0),
        minHopCumulativeLoss:
          (previous?.minHopCumulativeLoss ?? 0) +
          routeLoss(minHopRoute.path) * trafficPackets,
        dynamicCumulativeLoss:
          (previous?.dynamicCumulativeLoss ?? 0) +
          routeLoss(dynamicRoute.path) * trafficPackets,
      };
      const frame: SimulationHistoryFrame = {
        timeStep: current.simulationState.timeStep,
        recordedAt: Date.now(),
        nodes: current.nodes.map((node) => ({ ...node })),
        edges: current.edges.map((edge) => ({ ...edge })),
        metrics: { ...current.simulationState.metrics },
        comparison,
        throughputMbps: current.edges.reduce(
          (total, edge) => total + (edge.status === "severed" ? 0 : edge.flowRate),
          0,
        ),
      };
      const timeline = [...current.timeline];
      const previousFrame = timeline[timeline.length - 1];
      if (previousFrame?.timeStep === frame.timeStep) timeline[timeline.length - 1] = frame;
      else timeline.push(frame);
      return { ...current, timeline: timeline.slice(-TIMELINE_LIMIT) };
    },
    [destId, sourceId],
  );

  const commit = useCallback(
    (update: (current: SimulationSnapshot) => SimulationSnapshot) => {
      const next = update(snapshotRef.current);
      snapshotRef.current = next;
      setSnapshot(next);
    },
    [],
  );

  const record = useCallback(
    (
      current: SimulationSnapshot,
      kind: SimulationLogEntry["kind"],
      message: string,
      packetLoss?: number,
      related?: { nodeId?: string; edgeId?: string },
    ): SimulationSnapshot => ({
      ...current,
      history: [
        ...current.history,
        {
          id: historyId.current++,
          timeStep: current.simulationState.timeStep,
          kind,
          message,
          ...(packetLoss === undefined ? {} : { packetLoss }),
          ...related,
        },
      ].slice(-HISTORY_LIMIT),
    }),
    [],
  );

  const resolveRoute = useCallback(
    (
      nodes: Node[],
      edges: Edge[],
      from: string,
      to: string,
      algorithm: SimulationState["routingAlgorithm"],
      forceDijkstra = false,
    ) => {
      return forceDijkstra || algorithm === "dijkstra"
        ? runDijkstra(nodes, edges, from, to)
        : runBellmanFord(nodes, edges, from, to);
    },
    [],
  );

  const tick = useCallback(
    (elapsedMs = BASE_TICK_MS) => {
      const now = Date.now();
      commit((current) => {
        let next: SimulationSnapshot = {
          ...current,
          nodes: current.nodes.map((node) => ({ ...node })),
          edges: current.edges.map((edge) => ({ ...edge })),
          packets: current.packets.map((packet) => ({ ...packet, path: [...packet.path] })),
          simulationState: {
            ...current.simulationState,
            timeStep: current.simulationState.timeStep + 1,
            metrics: { ...current.simulationState.metrics },
          },
        };
        const nodesById = new Map(next.nodes.map((node) => [node.id, node]));
        const droppedPacketIds = new Set<string>();
        const deliveredPacketIds = new Set<string>();

        for (const [packetId, queued] of queueByPacket.current) {
          const node = nodesById.get(queued.nodeId);
          if (!node) {
            queueByPacket.current.delete(packetId);
            continue;
          }

          node.queueSize = Math.max(0, node.queueSize - 1);
          queueByPacket.current.delete(packetId);
          const packet = next.packets.find((item) => item.id === packetId);
          if (
            packet &&
            packet.path[packet.currentEdgeIndex] === packet.targetId &&
            packet.targetId === queued.nodeId
          ) {
            deliveredPacketIds.add(packetId);
            const latency = packetLatency.current.get(packetId) ?? 0;
            const deliveredCount = Math.max(
              0,
              next.simulationState.metrics.totalPackets -
                next.simulationState.metrics.droppedPackets -
                deliveredPacketIds.size,
            );
            next.simulationState.metrics.avgLatency =
              deliveredCount === 0
                ? latency
                : (next.simulationState.metrics.avgLatency * deliveredCount + latency) /
                  (deliveredCount + 1);
            packetLatency.current.delete(packetId);
            next = record(next, "delivery", `Packet ${packetId} reached ${node.label}.`);
          }
        }

        for (const packet of next.packets) {
          if (deliveredPacketIds.has(packet.id)) continue;
          const queuedAt = queueByPacket.current.get(packet.id);
          if (queuedAt) {
            const waitDuration = now - queuedAt.arrivedAt;
            if (waitDuration < BASE_TICK_MS / Math.max(speed, 0.1) / 2) continue;
          }

          const edge = next.edges.find(
            (candidate) =>
              candidate.source === packet.path[packet.currentEdgeIndex] &&
              candidate.target === packet.path[packet.currentEdgeIndex + 1],
          );
          if (!edge || edge.status === "severed") {
            const reroute = resolveRoute(
              next.nodes,
              next.edges,
              packet.path[packet.currentEdgeIndex],
              packet.targetId,
              next.simulationState.routingAlgorithm,
              true,
            );
            if (!reroute.path) {
              droppedPacketIds.add(packet.id);
              next.simulationState.metrics.droppedPackets += 1;
              packetLatency.current.delete(packet.id);
              next = record(next, "drop", `Packet ${packet.id} dropped: no route remains.`);
              continue;
            }
            packet.path = [
              ...packet.path.slice(0, packet.currentEdgeIndex),
              ...reroute.path,
            ];
            packet.currentEdgeIndex = Math.max(0, packet.currentEdgeIndex);
            packet.progress = 0;
            next = record(next, "reroute", `Packet ${packet.id} rerouted around an unavailable link.`);
          }

          const activeEdge = next.edges.find(
            (candidate) =>
              candidate.source === packet.path[packet.currentEdgeIndex] &&
              candidate.target === packet.path[packet.currentEdgeIndex + 1],
          );
          if (!activeEdge) {
            droppedPacketIds.add(packet.id);
            next.simulationState.metrics.droppedPackets += 1;
            packetLatency.current.delete(packet.id);
            next = record(next, "drop", `Packet ${packet.id} dropped: its next link is missing.`);
            continue;
          }

          if (activeEdge.flowRate > activeEdge.capacity) {
            const packetLoss =
              activeEdge.flowRate > 0
                ? ((activeEdge.flowRate - activeEdge.capacity) / activeEdge.flowRate) * 100
                : 0;
            droppedPacketIds.add(packet.id);
            next.simulationState.metrics.droppedPackets += 1;
            packetLatency.current.delete(packet.id);
            next = record(
              next,
              "drop",
              `Packet ${packet.id} dropped on ${activeEdge.source} → ${activeEdge.target}; offered load exceeds link capacity.`,
              packetLoss,
              { nodeId: activeEdge.target, edgeId: activeEdge.id },
            );
            continue;
          }

          packet.progress += packet.speed * speed;
          if (packet.progress < 1) continue;

          const reachedNodeId = activeEdge.target;
          const reachedNode = nodesById.get(reachedNodeId);
          if (!reachedNode) {
            droppedPacketIds.add(packet.id);
            next.simulationState.metrics.droppedPackets += 1;
            packetLatency.current.delete(packet.id);
            next = record(next, "drop", `Packet ${packet.id} dropped: destination node is unavailable.`);
            continue;
          }

          const attemptedQueueSize = reachedNode.queueSize + 1;
          if (attemptedQueueSize > reachedNode.maxQueue) {
            const packetLoss = computePacketLoss(attemptedQueueSize, reachedNode.maxQueue);
            droppedPacketIds.add(packet.id);
            next.simulationState.metrics.droppedPackets += 1;
            packetLatency.current.delete(packet.id);
            next = record(
              next,
              "drop",
              `Packet ${packet.id} dropped at ${reachedNode.label}; queue capacity exceeded.`,
              packetLoss,
              { nodeId: reachedNode.id, edgeId: activeEdge.id },
            );
            continue;
          }

          reachedNode.queueSize = attemptedQueueSize;
          packetLatency.current.set(
            packet.id,
            (packetLatency.current.get(packet.id) ?? 0) + activeEdge.currentCost,
          );
          packet.currentEdgeIndex += 1;
          packet.progress = 0;
          queueByPacket.current.set(packet.id, {
            nodeId: reachedNodeId,
            arrivedAt: now,
          });
        }

        next.packets = next.packets.filter(
          (packet) => !droppedPacketIds.has(packet.id) && !deliveredPacketIds.has(packet.id),
        );

        const trafficPerTick =
          (next.simulationState.trafficRate * Math.max(0, elapsedMs)) / 1000;
        generatedFraction.current += trafficPerTick;
        const packetsToGenerate = Math.floor(generatedFraction.current);
        generatedFraction.current -= packetsToGenerate;
        const generationRoute =
          packetsToGenerate > 0
            ? resolveRoute(
                next.nodes,
                next.edges,
                sourceId,
                destId,
                next.simulationState.routingAlgorithm,
              )
            : null;
        if (generationRoute && !generationRoute.path) {
          generatedFraction.current = 0;
          next.generationError =
            generationRoute.error ?? `Target Unreachable: no route from ${sourceId} to ${destId}.`;
          if (current.generationError !== next.generationError) {
            next = record(next, "error", `Target Unreachable: ${next.generationError}`);
          }
        } else if (generationRoute?.path) {
          next.generationError = null;
        }
        for (let index = 0; index < packetsToGenerate; index += 1) {
          if (!generationRoute?.path) break;
          const route = generationRoute;
          if (!route.path) {
            continue;
          }

          if (route.path.length === 1) {
            next.simulationState.metrics.totalPackets += 1;
            const deliveredCount = Math.max(
              0,
              next.simulationState.metrics.totalPackets -
                next.simulationState.metrics.droppedPackets -
                1,
            );
            next.simulationState.metrics.avgLatency =
              deliveredCount === 0
                ? 0
                : (next.simulationState.metrics.avgLatency * deliveredCount) /
                  (deliveredCount + 1);
            next = record(next, "delivery", `Packet delivered locally at ${sourceId}.`);
            continue;
          }

          const packetId = `sim-${nextPacketId.current++}`;
          next.packets.push({
            id: packetId,
            sourceId,
            targetId: destId,
            path: route.path,
            currentEdgeIndex: 0,
            progress: 0,
            speed: 0.025,
          });
          packetLatency.current.set(packetId, 0);
          next.simulationState.metrics.totalPackets += 1;
        }

        const updatedNodes = new Map(next.nodes.map((node) => [node.id, node]));
        next.edges = next.edges.map((edge) => {
          if (edge.status === "severed") return edge;
          const target = updatedNodes.get(edge.target);
          if (!target) return edge;
          const saturation = target.maxQueue > 0 ? target.queueSize / target.maxQueue : 0;
          const currentCost = edgeCostForTargetQueue(edge, target);
          return {
            ...edge,
            currentCost,
            status:
              saturation >= 0.8 || edge.flowRate > edge.capacity
                ? "congested"
                : "active",
          };
        });

        return appendHistoryFrame(next, Math.max(0, elapsedMs) / 1000);
      });
    },
    [appendHistoryFrame, commit, destId, record, resolveRoute, sourceId, speed],
  );

  useEffect(() => {
    if (!snapshot.simulationState.isRunning) return undefined;
    const intervalMs = BASE_TICK_MS / Math.max(speed, 0.1);
    const timer = window.setInterval(() => tick(intervalMs), intervalMs);
    return () => window.clearInterval(timer);
  }, [snapshot.simulationState.isRunning, speed, tick]);

  const togglePlay = useCallback(() => {
    commit((current) => ({
      ...current,
      simulationState: {
        ...current.simulationState,
        isRunning: !current.simulationState.isRunning,
      },
    }));
  }, [commit]);

  const stepSimulation = useCallback(() => tick(), [tick]);

  const resetSimulation = useCallback(() => {
    queueByPacket.current.clear();
    packetLatency.current.clear();
    generatedFraction.current = 0;
    nextPacketId.current = 1;
    historyId.current = 1;
    setSpeedState(1);
    setSourceId("n1");
    setDestId("n7");
    const initial = copyInitialSnapshot();
    initial.simulationState.timeStep = 0;
    snapshotRef.current = initial;
    setSnapshot(initial);
  }, []);

  const cutEdge = useCallback(
    (edgeId: string) => {
      commit((current) => {
        const edge = current.edges.find((candidate) => candidate.id === edgeId);
        if (!edge || edge.status === "severed") return current;

        const next: SimulationSnapshot = {
          ...current,
          nodes: current.nodes.map((node) => ({ ...node })),
          edges: current.edges.map((candidate) =>
            candidate.id === edgeId ? { ...candidate, status: "severed" } : { ...candidate },
          ),
          packets: current.packets.map((packet) => ({ ...packet, path: [...packet.path] })),
          simulationState: {
            ...current.simulationState,
            metrics: { ...current.simulationState.metrics },
          },
        };
        const affectedPackets = next.packets.filter((packet) => {
          for (let index = packet.currentEdgeIndex; index < packet.path.length - 1; index += 1) {
            if (packet.path[index] === edge.source && packet.path[index + 1] === edge.target) {
              return true;
            }
          }
          return false;
        });

        let updated = record(next, "info", `Link ${edge.source} → ${edge.target} was cut.`);
        for (const packet of affectedPackets) {
          const queued = queueByPacket.current.get(packet.id);
          const currentNodeId = queued?.nodeId ?? packet.path[packet.currentEdgeIndex];
          if (queued) {
            const queueNode = updated.nodes.find((node) => node.id === queued.nodeId);
            if (queueNode) queueNode.queueSize = Math.max(0, queueNode.queueSize - 1);
            queueByPacket.current.delete(packet.id);
          }

          const route = resolveRoute(
            updated.nodes,
            updated.edges,
            currentNodeId,
            packet.targetId,
            updated.simulationState.routingAlgorithm,
            true,
          );
          if (!route.path) {
            updated.packets = updated.packets.filter((candidate) => candidate.id !== packet.id);
            updated.simulationState.metrics.droppedPackets += 1;
            packetLatency.current.delete(packet.id);
            updated = record(
              updated,
              "drop",
              `Packet ${packet.id} dropped after link failure; no alternate route exists.`,
            );
            continue;
          }

          if (route.path.length === 1) {
            updated.packets = updated.packets.filter((candidate) => candidate.id !== packet.id);
            packetLatency.current.delete(packet.id);
            updated = record(updated, "delivery", `Packet ${packet.id} reached ${currentNodeId}.`);
            continue;
          }

          const currentPathIndex = Math.max(0, packet.path.indexOf(currentNodeId));
          packet.path = [
            ...packet.path.slice(0, currentPathIndex),
            ...route.path,
          ];
          packet.currentEdgeIndex = currentPathIndex;
          packet.progress = 0;
          updated = record(updated, "reroute", `Packet ${packet.id} rerouted after link failure.`);
        }
        return appendHistoryFrame(updated, 0);
      });
    },
    [appendHistoryFrame, commit, record, resolveRoute],
  );

  const setTrafficRate = useCallback(
    (rate: number) => {
      if (!Number.isFinite(rate)) return;
      const trafficRate = Math.min(100, Math.max(0, rate));
      commit((current) => ({
        ...current,
        simulationState: { ...current.simulationState, trafficRate },
      }));
    },
    [commit],
  );

  const setEdgeFlowRate = useCallback(
    (edgeId: string, rate: number) => {
      if (!Number.isFinite(rate) || rate < 0) return;
      commit((current) => {
        const updated: SimulationSnapshot = {
          ...current,
          edges: current.edges.map((edge) => {
            if (edge.id !== edgeId) return edge;
            const flowRate = rate;
            const target = current.nodes.find((node) => node.id === edge.target);
            const saturated =
              target !== undefined &&
              target.maxQueue > 0 &&
              target.queueSize / target.maxQueue >= 0.8;
            return {
              ...edge,
              flowRate,
              status:
                edge.status === "severed"
                  ? "severed"
                  : flowRate > edge.capacity || saturated
                    ? "congested"
                    : "active",
            };
          }),
        };
        return appendHistoryFrame(updated, 0);
      });
    },
    [appendHistoryFrame, commit],
  );

  const setSpeed = useCallback((nextSpeed: number) => {
    if (Number.isFinite(nextSpeed)) setSpeedState(Math.min(3, Math.max(0.5, nextSpeed)));
  }, []);

  const setSourceDest = useCallback((source: string, dest: string) => {
    setSourceId(source);
    setDestId(dest);
  }, []);

  const setRoutingAlgorithm = useCallback(
    (routingAlgorithm: SimulationState["routingAlgorithm"]) => {
      commit((current) => ({
        ...current,
        simulationState: { ...current.simulationState, routingAlgorithm },
      }));
    },
    [commit],
  );

  const disconnectDestination = useCallback(
    (destinationId: string) => {
      commit((current) => {
        const incoming = current.edges.filter(
          (edge) => edge.target === destinationId && edge.status !== "severed",
        );
        if (incoming.length === 0) return current;

        const disconnectedEdges = current.edges.map((edge) =>
          edge.target === destinationId ? { ...edge, status: "severed" as const } : { ...edge },
        );
        let updated: SimulationSnapshot = {
          ...current,
          nodes: current.nodes.map((node) => ({ ...node })),
          edges: disconnectedEdges,
          packets: current.packets.map((packet) => ({ ...packet, path: [...packet.path] })),
          simulationState: {
            ...current.simulationState,
            metrics: { ...current.simulationState.metrics },
          },
        };

        for (const edge of incoming) {
          const affectedPackets = updated.packets.filter((packet) =>
            packet.path.slice(packet.currentEdgeIndex).some(
              (nodeId, index, remainingPath) =>
                nodeId === edge.source && remainingPath[index + 1] === edge.target,
            ),
          );
          for (const packet of affectedPackets) {
            const currentNodeId = packet.path[packet.currentEdgeIndex];
            if (!currentNodeId) continue;
            const route = runDijkstra(updated.nodes, updated.edges, currentNodeId, packet.targetId);
            if (!route.path) {
              updated.packets = updated.packets.filter((candidate) => candidate.id !== packet.id);
              updated.simulationState.metrics.droppedPackets += 1;
              packetLatency.current.delete(packet.id);
              const queued = queueByPacket.current.get(packet.id);
              if (queued) {
                const queueNode = updated.nodes.find((node) => node.id === queued.nodeId);
                if (queueNode) queueNode.queueSize = Math.max(0, queueNode.queueSize - 1);
                queueByPacket.current.delete(packet.id);
              }
              updated = record(updated, "drop", `Packet ${packet.id} dropped after destination disconnection.`);
              continue;
            }

            const pathIndex = Math.max(0, packet.path.indexOf(currentNodeId));
            packet.path = [...packet.path.slice(0, pathIndex), ...route.path];
            packet.currentEdgeIndex = pathIndex;
            packet.progress = 0;
            const queued = queueByPacket.current.get(packet.id);
            if (queued) {
              const queueNode = updated.nodes.find((node) => node.id === queued.nodeId);
              if (queueNode) queueNode.queueSize = Math.max(0, queueNode.queueSize - 1);
              queueByPacket.current.delete(packet.id);
            }
            updated = record(updated, "reroute", `Packet ${packet.id} rerouted after destination link failure.`);
          }
        }

        const route = resolveRoute(
          updated.nodes,
          updated.edges,
          sourceId,
          destinationId,
          updated.simulationState.routingAlgorithm,
        );
        if (!route.path) {
          generatedFraction.current = 0;
          updated.generationError = `Target Unreachable: ${route.error ?? `no route from ${sourceId} to ${destinationId}.`}`;
          updated = record(updated, "error", updated.generationError);
        }
        updated = record(updated, "info", `All incoming links to ${destinationId} were disconnected.`);
        return appendHistoryFrame(updated, 0);
      });
    },
    [appendHistoryFrame, commit, record, resolveRoute, sourceId],
  );

  const restoreNetwork = useCallback(() => {
    queueByPacket.current.clear();
    packetLatency.current.clear();
    generatedFraction.current = 0;
    nextPacketId.current = 1;
    historyId.current = 1;
    const initial = copyInitialSnapshot();
    initial.simulationState = {
      ...initialSimulation,
      timeStep: snapshotRef.current.simulationState.timeStep,
      isRunning: snapshotRef.current.simulationState.isRunning,
      metrics: { ...initialSimulation.metrics },
    };
    snapshotRef.current = initial;
    setSnapshot(initial);
  }, []);

  return {
    ...snapshot,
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
  };
}
