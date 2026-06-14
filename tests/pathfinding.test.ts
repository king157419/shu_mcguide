import { describe, expect, it } from "vitest";
import { compareAlgorithms, findRoute, searchRoute, type CampusGraph } from "../src/index";

// 坐标与道路距离几何一致（直线距离 ≤ 道路距离），保证 A* 启发值可采纳/一致。
// 最优路线 start->n1->n2->goal 总长 300；经 detour 的支路 800 应被 A* 剪掉。
const campus: CampusGraph = {
  buildings: [
    { id: "start", name: "起点", mc: { x: 0, y: 64, z: 0 } },
    { id: "n1", name: "N1", mc: { x: 100, y: 64, z: 0 } },
    { id: "n2", name: "N2", mc: { x: 100, y: 64, z: 100 } },
    { id: "detour", name: "绕行", mc: { x: -200, y: 64, z: 0 } },
    { id: "goal", name: "终点", mc: { x: 200, y: 64, z: 100 } }
  ],
  roads: [
    { from: "start", to: "n1", distance: 100 },
    { from: "n1", to: "n2", distance: 100 },
    { from: "n2", to: "goal", distance: 100 },
    { from: "start", to: "detour", distance: 200 },
    { from: "detour", to: "goal", distance: 600 }
  ]
};

describe("searchRoute", () => {
  it("A* returns the same optimal route and total as Dijkstra", () => {
    const dijkstra = searchRoute(campus, "start", "goal", "distance", { algorithm: "dijkstra" });
    const astar = searchRoute(campus, "start", "goal", "distance", { algorithm: "astar" });

    expect(astar.route.total).toBe(dijkstra.route.total);
    expect(astar.route.total).toBe(300);
    expect(astar.route.path.map((building) => building.id)).toEqual(["start", "n1", "n2", "goal"]);
    expect(astar.route.path.map((building) => building.id)).toEqual(
      dijkstra.route.path.map((building) => building.id)
    );
  });

  it("A* prunes the detour and expands no more nodes than Dijkstra", () => {
    const { dijkstra, astar } = compareAlgorithms(campus, "start", "goal", "distance");

    expect(astar.stats.expandedCount).toBeLessThanOrEqual(dijkstra.stats.expandedCount);
    expect(astar.stats.expanded).not.toContain("detour");
    expect(dijkstra.stats.expanded).toContain("detour");
    // 终点被扩展后立即停止；探索顺序被记录用于可视化。
    expect(astar.stats.expanded.at(-1)).toBe("goal");
    expect(astar.stats.expanded[0]).toBe("start");
  });

  it("records the algorithm and keeps findRoute as a Dijkstra wrapper", () => {
    const outcome = searchRoute(campus, "start", "goal", "distance", { algorithm: "astar" });
    expect(outcome.stats.algorithm).toBe("astar");
    expect(outcome.stats.frontierPushes).toBeGreaterThan(0);

    expect(findRoute(campus, "start", "goal", "distance")).toEqual(
      searchRoute(campus, "start", "goal", "distance", { algorithm: "dijkstra" }).route
    );
  });

  it("throws the same Chinese errors as findRoute", () => {
    expect(() => searchRoute(campus, "不存在", "goal", "distance", { algorithm: "astar" })).toThrow(
      "未找到建筑：不存在"
    );

    const disconnected: CampusGraph = {
      buildings: [...campus.buildings, { id: "island", name: "孤岛" }],
      roads: campus.roads
    };
    expect(() => searchRoute(disconnected, "start", "island", "distance")).toThrow(
      "起点 到 孤岛 之间没有可达路线"
    );
  });

  it("degrades to Dijkstra for the time metric (admissible h = 0)", () => {
    const timed: CampusGraph = {
      buildings: campus.buildings,
      roads: campus.roads.map((road) => ({ ...road, time: road.distance / 50 }))
    };

    const { dijkstra, astar } = compareAlgorithms(timed, "start", "goal", "time");
    expect(astar.route.total).toBe(dijkstra.route.total);
    expect(astar.stats.expandedCount).toBe(dijkstra.stats.expandedCount);
  });
});
