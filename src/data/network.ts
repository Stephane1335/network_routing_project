import type { Edge, Node, Packet, SimulationState } from "../types/network";

export const initialNodes: Node[] = [
  { id: "n1", label: "Northstar", x: 16, y: 28, queueSize: 22, maxQueue: 100, status: "active" },
  { id: "n2", label: "Atlas", x: 42, y: 16, queueSize: 64, maxQueue: 100, status: "degraded" },
  { id: "n3", label: "Relay 03", x: 69, y: 29, queueSize: 12, maxQueue: 100, status: "active" },
  { id: "n4", label: "Core node", x: 39, y: 55, queueSize: 38, maxQueue: 100, status: "active" },
  { id: "n5", label: "Gateway", x: 80, y: 57, queueSize: 81, maxQueue: 100, status: "degraded" },
  { id: "n6", label: "Edge 06", x: 19, y: 78, queueSize: 7, maxQueue: 100, status: "active" },
  { id: "n7", label: "Endpoint", x: 62, y: 84, queueSize: 16, maxQueue: 100, status: "active" },
];

export const initialEdges: Edge[] = [
  { id: "e1", source: "n1", target: "n2", baseCost: 18, currentCost: 18, capacity: 100, flowRate: 42, status: "active" },
  { id: "e2", source: "n2", target: "n3", baseCost: 24, currentCost: 39, capacity: 100, flowRate: 84, status: "congested" },
  { id: "e3", source: "n1", target: "n4", baseCost: 22, currentCost: 22, capacity: 100, flowRate: 31, status: "active" },
  { id: "e4", source: "n2", target: "n4", baseCost: 14, currentCost: 14, capacity: 100, flowRate: 56, status: "active" },
  { id: "e5", source: "n3", target: "n5", baseCost: 19, currentCost: 19, capacity: 100, flowRate: 47, status: "active" },
  { id: "e6", source: "n4", target: "n5", baseCost: 16, currentCost: 16, capacity: 100, flowRate: 72, status: "active" },
  { id: "e7", source: "n4", target: "n6", baseCost: 21, currentCost: 21, capacity: 100, flowRate: 25, status: "active" },
  { id: "e8", source: "n4", target: "n7", baseCost: 27, currentCost: 27, capacity: 100, flowRate: 39, status: "active" },
  { id: "e9", source: "n5", target: "n7", baseCost: 17, currentCost: 17, capacity: 100, flowRate: 66, status: "active" },
  { id: "e10", source: "n6", target: "n7", baseCost: 31, currentCost: 31, capacity: 100, flowRate: 21, status: "severed" },
];

export const initialPackets: Packet[] = [
  { id: "p1", sourceId: "n1", targetId: "n7", path: ["n1", "n4", "n5", "n7"], currentEdgeIndex: 0, progress: 0.44, speed: 0.025 },
  { id: "p2", sourceId: "n2", targetId: "n5", path: ["n2", "n3", "n5"], currentEdgeIndex: 0, progress: 0.68, speed: 0.032 },
  { id: "p3", sourceId: "n2", targetId: "n7", path: ["n2", "n4", "n5", "n7"], currentEdgeIndex: 1, progress: 0.25, speed: 0.02 },
  { id: "p4", sourceId: "n1", targetId: "n5", path: ["n1", "n2", "n3", "n5"], currentEdgeIndex: 1, progress: 0.81, speed: 0.028 },
  { id: "p5", sourceId: "n3", targetId: "n7", path: ["n3", "n5", "n7"], currentEdgeIndex: 0, progress: 0.17, speed: 0.023 },
];

export const initialSimulation: SimulationState = {
  timeStep: 248,
  isRunning: false,
  trafficRate: 42,
  routingAlgorithm: "dijkstra",
  metrics: {
    totalPackets: 1284,
    droppedPackets: 17,
    avgLatency: 24.8,
  },
};
