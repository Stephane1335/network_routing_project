/**
 * A router or endpoint in the simulated network topology.
 *
 * Coordinates are expressed in the network canvas' normalized 0–100 space.
 * `queueSize` is the current number of packets waiting to be forwarded, while
 * `maxQueue` is the node's queue limit (100 packets by default). A node that
 * reaches its limit may contribute to packet drops; `status` indicates its
 * operational health independently of its queue occupancy.
 */
export interface Node {
  /** Stable identifier used by links, routes, and packet endpoints. */
  id: string;
  /** Human-readable name displayed in the topology and node details. */
  label: string;
  /** Horizontal position on the normalized 0–100 network canvas. */
  x: number;
  /** Vertical position on the normalized 0–100 network canvas. */
  y: number;
  /** Number of packets currently waiting in this node's forwarding queue. */
  queueSize: number;
  /** Maximum packets the node can hold; defaults to 100 packets. */
  maxQueue: number;
  /** Whether the node is operating normally, underperforming, or unavailable. */
  status: "active" | "degraded" | "failed";
}

/**
 * A directed connection between two nodes in the network topology.
 *
 * Costs are measured in milliseconds and capacity in megabits per second.
 * `currentCost` can reflect dynamic conditions such as congestion, whereas
 * `baseCost` represents the link's nominal latency. `flowRate` records the
 * traffic currently carried by the link in Mbps. Severed links are unusable;
 * congested links remain connected but may have increased latency.
 */
export interface Edge {
  /** Stable identifier for this link. */
  id: string;
  /** Identifier of the node where traffic enters this directed link. */
  source: string;
  /** Identifier of the node where traffic leaves this directed link. */
  target: string;
  /** Nominal one-way link latency, measured in milliseconds. */
  baseCost: number;
  /** Current one-way latency after dynamic network conditions, in milliseconds. */
  currentCost: number;
  /** Maximum link throughput, measured in megabits per second. */
  capacity: number;
  /** Current traffic carried by this link, measured in Mbps. */
  flowRate: number;
  /** Operational condition of the link and its available forwarding capacity. */
  status: "active" | "severed" | "congested";
}

/**
 * A unit of traffic moving through the simulated network.
 *
 * `path` is the ordered route of node IDs from source to destination.
 * `currentEdgeIndex` identifies the path segment currently being traversed
 * (the edge from `path[index]` to `path[index + 1]`), and `progress` describes
 * how far the packet has advanced along that segment, from 0 to 1. `speed`
 * controls progress per simulation tick and is intentionally unit-agnostic so
 * the simulation can tune animation independently from real-world bandwidth.
 */
export interface Packet {
  /** Stable identifier for this packet. */
  id: string;
  /** Identifier of the node that originated this packet. */
  sourceId: string;
  /** Identifier of the packet's intended destination node. */
  targetId: string;
  /** Ordered node IDs describing the route currently assigned to the packet. */
  path: string[];
  /** Index of the path edge currently being traversed. */
  currentEdgeIndex: number;
  /** Fraction of the current edge traversed, constrained to the range 0–1. */
  progress: number;
  /** Amount of route progress made by the packet on each simulation tick. */
  speed: number;
}

/**
 * Aggregate counters displayed by the simulation's monitoring panels.
 *
 * `totalPackets` counts packets introduced into the simulation, `droppedPackets`
 * counts packets discarded by the network, and `avgLatency` is the mean
 * end-to-end packet latency measured in milliseconds.
 */
export interface SimulationMetrics {
  /** Cumulative number of packets introduced into the simulation. */
  totalPackets: number;
  /** Cumulative number of packets dropped before reaching their destination. */
  droppedPackets: number;
  /** Mean end-to-end latency of delivered packets, measured in milliseconds. */
  avgLatency: number;
}

/**
 * Runtime settings and aggregate measurements for one simulation session.
 *
 * `timeStep` is the number of elapsed simulation ticks. The traffic rate is
 * measured in packets per second, and the selected routing algorithm determines
 * how paths are calculated for the topology.
 */
export interface SimulationState {
  /** Number of simulation ticks elapsed since the session began. */
  timeStep: number;
  /** Whether simulation ticks are currently advancing automatically. */
  isRunning: boolean;
  /** Packet generation rate requested by the simulation, in packets/second. */
  trafficRate: number;
  /** Shortest-path algorithm currently selected for route calculations. */
  routingAlgorithm: "dijkstra" | "bellman-ford";
  /** Cumulative traffic and latency measurements for this simulation session. */
  metrics: SimulationMetrics;
}

/**
 * A single inspectable event in an algorithm's route-calculation trace.
 *
 * `visitedNodes` identifies the nodes considered through this step, while
 * `currentShortestPaths` maps each reachable node ID to its best-known
 * distance from the algorithm's source. `activeEdge` identifies the edge
 * currently being relaxed or evaluated, if any. The explanation is suitable
 * for display in a step-by-step algorithm inspector.
 */
export interface AlgorithmStep {
  /** One-based position of this event in the algorithm trace. */
  stepNumber: number;
  /** IDs of nodes finalized or examined by the algorithm up to this step. */
  visitedNodes: string[];
  /** Best-known distance from the source for each reachable node ID. */
  currentShortestPaths: Record<string, number>;
  /** Edge currently evaluated in this step, or null when no edge is active. */
  activeEdge: Edge | null;
  /** Human-readable description of the algorithm's action at this step. */
  explanation: string;
}
