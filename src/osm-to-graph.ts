/**
 * OSM -> 校园路网图转换器（PRD F2，方案二：路网级图）。
 *
 * 输入：Overpass 导出的原始 JSON（道路 way + 命名建筑 way + 节点几何）。
 * 输出：现有引擎可直接读取的 CampusGraph（buildings/roads）JSON，其中
 *   - 道路交叉点/端点  -> 图顶点（id `n<nodeId>`）；
 *   - 命名建筑         -> 图顶点（id `b<wayId>`，name=OSM 名称，就近接入最近路口）；
 *   - 道路段           -> 边（权重=真实路长，弯道折点放进 road.path[]）。
 *
 * 经纬度按 Arnis 的 metadata.json 线性映射到 MC x/z（1:1，北纬大 => z 小，因 MC +Z 朝南）。
 * 边权用映射后的 MC 直线距离累加，使 A* 的“MC 直线距离”启发值天然可采纳（admissible）。
 *
 * 用法：
 *   npm run osm -- [--osm data/osm-raw.json] [--meta data/arnis-metadata.json]
 *                  [--out data/shu-campus.json] [--ground-y -52] [--max-access 200]
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { Building, CampusGraph, Road } from "./index";

type OsmNode = { type: "node"; id: number; lat: number; lon: number };
type OsmWay = { type: "way"; id: number; nodes: number[]; tags?: Record<string, string> };
type OsmElement = OsmNode | OsmWay;
type OsmDump = { elements: OsmElement[] };

type ArnisMetadata = {
  minMcX: number;
  maxMcX: number;
  minMcZ: number;
  maxMcZ: number;
  minGeoLat: number;
  maxGeoLat: number;
  minGeoLon: number;
  maxGeoLon: number;
};

type Point = { x: number; z: number };

// 不适合步行/不属于校园通行网络的道路类型。
const HIGHWAY_BLOCKLIST = new Set([
  "motorway",
  "motorway_link",
  "trunk",
  "trunk_link",
  "raceway",
  "construction",
  "proposed",
  "razed"
]);

function main(argv: string[]): void {
  const options = parseArgs(argv);
  const dump = JSON.parse(readFileSync(options.osm, "utf8")) as OsmDump;
  const meta = JSON.parse(readFileSync(options.meta, "utf8")) as ArnisMetadata;

  const nodes = new Map<number, OsmNode>();
  const ways: OsmWay[] = [];
  for (const element of dump.elements) {
    if (element.type === "node") {
      nodes.set(element.id, element);
    } else if (element.type === "way") {
      ways.push(element);
    }
  }

  const toMc = (nodeId: number): Point => {
    const node = nodes.get(nodeId);
    if (!node) {
      throw new Error(`OSM 节点缺失：${nodeId}`);
    }
    return geoToMc(node.lat, node.lon, meta);
  };

  const highways = ways.filter(
    (way) =>
      way.tags?.highway !== undefined &&
      !HIGHWAY_BLOCKLIST.has(way.tags.highway) &&
      way.nodes.length >= 2
  );
  const namedBuildings = ways.filter(
    (way) => way.tags?.building !== undefined && (way.tags.name ?? "").trim().length > 0
  );

  // 统计每个节点被多少条道路引用：>=2 即为路口（交叉点）。
  const wayCount = new Map<number, number>();
  for (const way of highways) {
    for (const nodeId of new Set(way.nodes)) {
      wayCount.set(nodeId, (wayCount.get(nodeId) ?? 0) + 1);
    }
  }

  const isVertex = (way: OsmWay, index: number, nodeId: number): boolean =>
    index === 0 || index === way.nodes.length - 1 || (wayCount.get(nodeId) ?? 0) >= 2;

  // 把每条道路切成“路口到路口”的边，度数为 2 的中间节点折叠成 road.path[]。
  const vertexIds = new Set<number>();
  const roads: Road[] = [];
  const seenEdge = new Set<string>();

  for (const way of highways) {
    let anchor = way.nodes[0];
    vertexIds.add(anchor);
    let bend: Point[] = [];
    let length = 0;
    let previous = toMc(anchor);

    for (let index = 1; index < way.nodes.length; index += 1) {
      const nodeId = way.nodes[index];
      const current = toMc(nodeId);
      length += distance(previous, current);
      previous = current;

      if (isVertex(way, index, nodeId)) {
        if (nodeId !== anchor) {
          const key = edgeKey(anchor, nodeId);
          if (!seenEdge.has(key)) {
            seenEdge.add(key);
            vertexIds.add(nodeId);
            roads.push({
              from: vertexNodeId(anchor),
              to: vertexNodeId(nodeId),
              distance: Math.max(1, Math.round(length)),
              ...(bend.length > 0 ? { path: bend.map((point) => withY(point, options.groundY)) } : {})
            });
          } else {
            vertexIds.add(nodeId);
          }
        }
        anchor = nodeId;
        bend = [];
        length = 0;
      } else {
        bend.push(current);
      }
    }
  }

  // 只保留最大连通分量：OSM 道路常有零散断裂段，否则部分建筑互相不可达。
  const keep = largestComponent(roads);
  const keptRoads = roads.filter((road) => keep.has(road.from));
  const vertexPoints = [...vertexIds]
    .map((nodeId) => ({ id: vertexNodeId(nodeId), point: toMc(nodeId) }))
    .filter((vertex) => keep.has(vertex.id));

  // 路口顶点 -> 图节点（仅保留主连通分量内的）。
  const buildings: Building[] = vertexPoints.map((vertex) => ({
    id: vertex.id,
    name: vertex.id,
    mc: withY(vertex.point, options.groundY)
  }));

  // 命名建筑 -> 图节点，就近接入主路网最近路口。
  const usedIds = new Set(buildings.map((building) => building.id));
  let attached = 0;
  let farthestAccess = 0;
  const accessRoads: Road[] = [];

  for (const way of namedBuildings) {
    const centroid = centroidOf(way, toMc);
    if (!centroid) {
      continue;
    }
    const nearest = nearestVertex(centroid, vertexPoints);
    if (!nearest) {
      continue;
    }
    const buildingId = uniqueId(`b${way.id}`, usedIds);
    buildings.push({
      id: buildingId,
      name: (way.tags?.name ?? buildingId).trim(),
      mc: withY(centroid, options.groundY)
    });
    const access = Math.max(1, Math.round(nearest.distance));
    accessRoads.push({ from: buildingId, to: nearest.id, distance: access });
    attached += 1;
    farthestAccess = Math.max(farthestAccess, access);
    if (nearest.distance > options.maxAccess) {
      process.stderr.write(
        `⚠ 建筑「${way.tags?.name}」距最近道路 ${access} 格，可能未接入主路网\n`
      );
    }
  }

  const graph: CampusGraph & { note: string } = {
    note:
      "由 src/osm-to-graph.ts 从 OSM 自动生成的上海大学宝山校区路网图（节点=路口+建筑，边权=真实路长，MC 坐标由 Arnis metadata 线性映射）。重新生成：npm run osm。",
    buildings,
    roads: [...keptRoads, ...accessRoads]
  };

  writeFileSync(options.out, JSON.stringify(graph, null, 2) + "\n", "utf8");

  process.stdout.write(
    [
      `已写出 ${options.out}`,
      `  路口节点：${vertexPoints.length}（丢弃断裂段 ${vertexIds.size - vertexPoints.length}）`,
      `  建筑节点：${attached} / ${namedBuildings.length}`,
      `  道路边：${keptRoads.length}`,
      `  接入边：${accessRoads.length}`,
      `  最远接入距离：${farthestAccess} 格`,
      `  地面 Y：${options.groundY}（进游戏后用 F3 核对）`
    ].join("\n") + "\n"
  );
}

function geoToMc(lat: number, lon: number, meta: ArnisMetadata): Point {
  const x =
    meta.minMcX +
    ((lon - meta.minGeoLon) / (meta.maxGeoLon - meta.minGeoLon)) * (meta.maxMcX - meta.minMcX);
  // 北纬越大越靠世界上方，对应 MC 的 z 越小（MC +Z 朝南）。
  const z =
    meta.minMcZ +
    ((meta.maxGeoLat - lat) / (meta.maxGeoLat - meta.minGeoLat)) * (meta.maxMcZ - meta.minMcZ);
  return { x: Math.round(x), z: Math.round(z) };
}

function centroidOf(way: OsmWay, toMc: (nodeId: number) => Point): Point | undefined {
  const points = way.nodes.map(toMc);
  if (points.length === 0) {
    return undefined;
  }
  const sum = points.reduce((acc, point) => ({ x: acc.x + point.x, z: acc.z + point.z }), { x: 0, z: 0 });
  return { x: Math.round(sum.x / points.length), z: Math.round(sum.z / points.length) };
}

function nearestVertex(
  point: Point,
  vertices: { id: string; point: Point }[]
): { id: string; distance: number } | undefined {
  let best: { id: string; distance: number } | undefined;
  for (const vertex of vertices) {
    const d = distance(point, vertex.point);
    if (!best || d < best.distance) {
      best = { id: vertex.id, distance: d };
    }
  }
  return best;
}

/** 用 BFS 求道路网（仅 road 边，不含建筑接入边）的最大连通分量，返回其顶点 id 集合。 */
function largestComponent(roads: Road[]): Set<string> {
  const adjacency = new Map<string, string[]>();
  const link = (a: string, b: string): void => {
    const list = adjacency.get(a);
    if (list) {
      list.push(b);
    } else {
      adjacency.set(a, [b]);
    }
  };
  for (const road of roads) {
    link(road.from, road.to);
    link(road.to, road.from);
  }

  const visited = new Set<string>();
  let best = new Set<string>();
  for (const start of adjacency.keys()) {
    if (visited.has(start)) {
      continue;
    }
    const component = new Set<string>();
    const queue = [start];
    visited.add(start);
    while (queue.length > 0) {
      const current = queue.pop() as string;
      component.add(current);
      for (const neighbor of adjacency.get(current) ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
    if (component.size > best.size) {
      best = component;
    }
  }
  return best;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function withY(point: Point, y: number): { x: number; y: number; z: number } {
  return { x: point.x, y, z: point.z };
}

function vertexNodeId(nodeId: number): string {
  return `n${nodeId}`;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function uniqueId(base: string, used: Set<string>): string {
  let candidate = base;
  let suffix = 1;
  while (used.has(candidate)) {
    candidate = `${base}_${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

type CliOptions = {
  osm: string;
  meta: string;
  out: string;
  groundY: number;
  maxAccess: number;
};

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    osm: "data/osm-raw.json",
    meta: "data/arnis-metadata.json",
    out: "data/shu-campus.json",
    groundY: -61,
    maxAccess: 200
  };
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    const value = argv[index + 1];
    if (value === undefined) {
      throw new Error(`缺少参数值：${key}`);
    }
    switch (key) {
      case "--osm":
        options.osm = value;
        break;
      case "--meta":
        options.meta = value;
        break;
      case "--out":
        options.out = value;
        break;
      case "--ground-y":
        options.groundY = Number(value);
        break;
      case "--max-access":
        options.maxAccess = Number(value);
        break;
      default:
        throw new Error(`未知参数：${key}`);
    }
  }
  return options;
}

if (process.argv[1]?.endsWith("osm-to-graph.ts") || process.argv[1]?.endsWith("osm-to-graph.js")) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`错误：${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

export { geoToMc, type ArnisMetadata };
