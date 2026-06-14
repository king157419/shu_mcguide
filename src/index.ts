import { MinHeap } from "./priority-queue";

export type RouteMetric = "distance" | "time";

export type MinecraftCoordinate = {
  x: number;
  y?: number;
  z: number;
};

export type Building = {
  id: string;
  name: string;
  aliases?: string[];
  mc?: MinecraftCoordinate;
};

export type Road = {
  from: string;
  to: string;
  distance: number;
  time?: number;
  bidirectional?: boolean;
  path?: MinecraftCoordinate[];
};

export type CampusGraph = {
  buildings: Building[];
  roads: Road[];
};

export type RouteSegment = {
  from: Building;
  to: Building;
  road: Road;
  reversed: boolean;
  weight: number;
};

export type RouteResult = {
  metric: RouteMetric;
  total: number;
  path: Building[];
  segments: RouteSegment[];
};

export type NearestBuilding = {
  building: Building;
  distance: number;
};

export type SearchAlgorithm = "dijkstra" | "astar";

export type SearchStats = {
  algorithm: SearchAlgorithm;
  /** 已扩展（确定最短代价）的节点 id，按扩展顺序排列；用于搜索过程可视化。 */
  expanded: string[];
  /** 已扩展节点数：对比 A* 与 Dijkstra 效率的关键指标。 */
  expandedCount: number;
  /** 入堆次数（边松弛产生的候选数）。 */
  frontierPushes: number;
};

export type SearchOutcome = {
  route: RouteResult;
  stats: SearchStats;
};

type Edge = {
  to: string;
  weight: number;
  road: Road;
  reversed: boolean;
};

type PreviousStep = {
  from: string;
  edge: Edge;
};

/**
 * 校园级最短路线（默认 Dijkstra）。这是生产路由入口，保持稳定的返回结构；
 * 需要算法对比或搜索统计时改用 {@link searchRoute} / {@link compareAlgorithms}。
 */
export function findRoute(
  campus: CampusGraph,
  fromQuery: string,
  toQuery: string,
  metric: RouteMetric
): RouteResult {
  return searchRoute(campus, fromQuery, toQuery, metric, { algorithm: "dijkstra" }).route;
}

/**
 * 统一的最短路线搜索：Dijkstra 与 A* 共用同一套最佳优先搜索，只在“启发值”上不同
 * （Dijkstra 的启发值恒为 0），并返回搜索过程统计（已扩展节点等），用于课设演示。
 */
export function searchRoute(
  campus: CampusGraph,
  fromQuery: string,
  toQuery: string,
  metric: RouteMetric,
  options: { algorithm?: SearchAlgorithm } = {}
): SearchOutcome {
  const algorithm = options.algorithm ?? "dijkstra";
  const from = resolveBuilding(campus, fromQuery);
  const to = resolveBuilding(campus, toQuery);
  const adjacency = buildAdjacency(campus, metric);
  const heuristic = algorithm === "astar" ? buildHeuristic(campus, metric, to) : () => 0;

  const search = bestFirstSearch(from.id, to.id, adjacency, heuristic);

  const total = search.distances.get(to.id) ?? Number.POSITIVE_INFINITY;
  if (!Number.isFinite(total)) {
    throw new Error(`${from.name} 到 ${to.name} 之间没有可达路线`);
  }

  return {
    route: {
      metric,
      total,
      ...rebuildRoute(campus, from.id, to.id, search.previous)
    },
    stats: {
      algorithm,
      expanded: search.expanded,
      expandedCount: search.expanded.length,
      frontierPushes: search.frontierPushes
    }
  };
}

/** 在同一起终点上同时跑 Dijkstra 与 A*，用于答辩对比“各自探索了多少节点”。 */
export function compareAlgorithms(
  campus: CampusGraph,
  fromQuery: string,
  toQuery: string,
  metric: RouteMetric
): { dijkstra: SearchOutcome; astar: SearchOutcome } {
  return {
    dijkstra: searchRoute(campus, fromQuery, toQuery, metric, { algorithm: "dijkstra" }),
    astar: searchRoute(campus, fromQuery, toQuery, metric, { algorithm: "astar" })
  };
}

type BestFirstResult = {
  distances: Map<string, number>;
  previous: Map<string, PreviousStep>;
  expanded: string[];
  frontierPushes: number;
};

/**
 * 最佳优先搜索（用二叉最小堆 + 惰性删除）。
 * 优先级 = g(已知最短代价) + h(启发值)。h≡0 即标准 Dijkstra；h 为可采纳启发值即 A*。
 * 一致（consistent）的启发值下，节点首次弹出即为最优，可直接确定。
 */
function bestFirstSearch(
  fromId: string,
  toId: string,
  adjacency: Map<string, Edge[]>,
  heuristic: (id: string) => number
): BestFirstResult {
  const distances = new Map<string, number>([[fromId, 0]]);
  const previous = new Map<string, PreviousStep>();
  const settled = new Set<string>();
  const expanded: string[] = [];
  let frontierPushes = 0;

  const frontier = new MinHeap<{ id: string; priority: number }>(
    (left, right) => left.priority - right.priority
  );
  frontier.push({ id: fromId, priority: heuristic(fromId) });
  frontierPushes += 1;

  while (!frontier.isEmpty()) {
    const current = frontier.pop() as { id: string; priority: number };
    if (settled.has(current.id)) {
      continue;
    }
    settled.add(current.id);
    expanded.push(current.id);
    if (current.id === toId) {
      break;
    }

    const currentDistance = distances.get(current.id) ?? Number.POSITIVE_INFINITY;
    for (const edge of adjacency.get(current.id) ?? []) {
      if (settled.has(edge.to)) {
        continue;
      }
      const candidate = currentDistance + edge.weight;
      if (candidate < (distances.get(edge.to) ?? Number.POSITIVE_INFINITY)) {
        distances.set(edge.to, candidate);
        previous.set(edge.to, { from: current.id, edge });
        frontier.push({ id: edge.to, priority: candidate + heuristic(edge.to) });
        frontierPushes += 1;
      }
    }
  }

  return { distances, previous, expanded, frontierPushes };
}

/**
 * A* 启发值。仅在 distance 度量、且建筑有 MC 坐标时启用水平直线距离。
 * 直线距离 ≤ 实际道路距离 ⇒ 可采纳（admissible）且一致（consistent），A* 仍得最优解。
 * time 度量没有可直接比较的单位，退化为 0（等价 Dijkstra）。
 */
function buildHeuristic(
  campus: CampusGraph,
  metric: RouteMetric,
  goal: Building
): (id: string) => number {
  if (metric !== "distance" || !goal.mc) {
    return () => 0;
  }
  const goalMc = goal.mc;
  const coordinates = new Map<string, MinecraftCoordinate>();
  for (const building of campus.buildings) {
    if (building.mc) {
      coordinates.set(building.id, building.mc);
    }
  }
  return (id: string) => {
    const mc = coordinates.get(id);
    return mc ? Math.hypot(mc.x - goalMc.x, mc.z - goalMc.z) : 0;
  };
}

export function resolveBuilding(campus: CampusGraph, query: string): Building {
  const normalizedQuery = normalizeName(query);
  const match = campus.buildings.find((building) => {
    const names = [building.id, building.name, ...(building.aliases ?? [])];
    return names.some((name) => normalizeName(name) === normalizedQuery);
  });

  if (!match) {
    throw new Error(`未找到建筑：${query}`);
  }

  return match;
}

export function findNearestBuilding(
  campus: CampusGraph,
  position: MinecraftCoordinate,
  maxRadius = 96
): NearestBuilding | undefined {
  let nearest: NearestBuilding | undefined;

  for (const building of campus.buildings) {
    if (!building.mc) {
      continue;
    }

    const distance = Math.hypot(building.mc.x - position.x, building.mc.z - position.z);
    if (distance <= maxRadius && (!nearest || distance < nearest.distance)) {
      nearest = { building, distance };
    }
  }

  return nearest;
}

function buildAdjacency(campus: CampusGraph, metric: RouteMetric): Map<string, Edge[]> {
  const adjacency = new Map<string, Edge[]>();
  for (const building of campus.buildings) {
    adjacency.set(building.id, []);
  }

  for (const road of campus.roads) {
    if (metric === "time" && road.time === undefined) {
      continue;
    }
    const weight = metric === "time" ? road.time as number : road.distance;
    adjacency.get(road.from)?.push({ to: road.to, weight, road, reversed: false });
    if (road.bidirectional !== false) {
      adjacency.get(road.to)?.push({ to: road.from, weight, road, reversed: true });
    }
  }

  return adjacency;
}

function rebuildRoute(
  campus: CampusGraph,
  fromId: string,
  toId: string,
  previous: Map<string, PreviousStep>
): { path: Building[]; segments: RouteSegment[] } {
  const ids: string[] = [];
  const segmentSteps: PreviousStep[] = [];
  let current = toId;

  while (current) {
    ids.unshift(current);
    if (current === fromId) {
      break;
    }

    const step = previous.get(current);
    if (!step) {
      break;
    }

    segmentSteps.unshift(step);
    current = step.from;
  }

  const path = ids.map((id) => {
    const building = campus.buildings.find((candidate) => candidate.id === id);
    if (!building) {
      throw new Error(`路线包含未知建筑：${id}`);
    }
    return building;
  });
  const buildingById = new Map(path.map((building) => [building.id, building]));

  return {
    path,
    segments: segmentSteps.map((step) => {
      const from = buildingById.get(step.from);
      const to = buildingById.get(step.edge.to);
      if (!from || !to) {
        throw new Error(`路线包含未知道路段：${step.from} -> ${step.edge.to}`);
      }
      return {
        from,
        to,
        road: step.edge.road,
        reversed: step.edge.reversed,
        weight: step.edge.weight
      };
    })
  };
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase();
}
