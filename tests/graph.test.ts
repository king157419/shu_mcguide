import { describe, expect, it } from "vitest";
import { findNearestBuilding, findRoute, type CampusGraph } from "../src/index";

const sampleCampus: CampusGraph = {
  buildings: [
    { id: "library", name: "图书馆", aliases: ["library"], mc: { x: 10, y: 64, z: 10 } },
    { id: "j-building", name: "J楼", aliases: ["教学楼"], mc: { x: 110, y: 64, z: 10 } },
    { id: "canteen", name: "食堂", aliases: ["canteen"], mc: { x: 210, y: 64, z: 60 } },
    { id: "gym", name: "体育馆", aliases: ["gym"], mc: { x: -80, y: 64, z: 20 } }
  ],
  roads: [
    { from: "library", to: "j-building", distance: 230, time: 4 },
    { from: "j-building", to: "canteen", distance: 180, time: 3 },
    { from: "library", to: "canteen", distance: 520, time: 6 },
    { from: "library", to: "gym", distance: 200, time: 5 },
    { from: "gym", to: "canteen", distance: 260, time: 4 }
  ]
};

describe("findRoute", () => {
  it("chooses the shortest distance route and returns total distance", () => {
    const result = findRoute(sampleCampus, "library", "canteen", "distance");

    expect(result.metric).toBe("distance");
    expect(result.total).toBe(410);
    expect(result.path.map((node) => node.id)).toEqual(["library", "j-building", "canteen"]);
  });

  it("returns the concrete road segments used by the route", () => {
    const result = findRoute(sampleCampus, "library", "canteen", "distance");

    expect(result.segments.map((segment) => `${segment.from.id}->${segment.to.id}`)).toEqual([
      "library->j-building",
      "j-building->canteen"
    ]);
    expect(result.segments.map((segment) => segment.road.distance)).toEqual([230, 180]);
  });

  it("can choose the fastest route independently from distance", () => {
    const result = findRoute(sampleCampus, "图书馆", "食堂", "time");

    expect(result.metric).toBe("time");
    expect(result.total).toBe(6);
    expect(result.path.map((node) => node.id)).toEqual(["library", "canteen"]);
  });

  it("excludes roads without explicit time from time routing", () => {
    const campus: CampusGraph = {
      buildings: [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
        { id: "c", name: "C" }
      ],
      roads: [
        { from: "a", to: "b", distance: 1 },
        { from: "b", to: "c", distance: 1 },
        { from: "a", to: "c", distance: 100, time: 9 }
      ]
    };

    expect(findRoute(campus, "a", "c", "time").path.map((building) => building.id)).toEqual(["a", "c"]);
    expect(findRoute(campus, "a", "c", "time").total).toBe(9);
  });

  it("resolves aliases when routing", () => {
    const result = findRoute(sampleCampus, "library", "教学楼", "distance");

    expect(result.total).toBe(230);
    expect(result.path.map((node) => node.name)).toEqual(["图书馆", "J楼"]);
  });

  it("reports an unknown building with a helpful Chinese error", () => {
    expect(() => findRoute(sampleCampus, "不存在的楼", "食堂", "distance")).toThrow(
      "未找到建筑：不存在的楼"
    );
  });

  it("reports disconnected destinations clearly", () => {
    const disconnected: CampusGraph = {
      ...sampleCampus,
      buildings: [...sampleCampus.buildings, { id: "lake", name: "湖心岛" }],
      roads: sampleCampus.roads
    };

    expect(() => findRoute(disconnected, "图书馆", "湖心岛", "distance")).toThrow(
      "图书馆 到 湖心岛 之间没有可达路线"
    );
  });
});

describe("findNearestBuilding", () => {
  it("uses horizontal Minecraft distance and honors the maximum radius", () => {
    const nearest = findNearestBuilding(sampleCampus, { x: 12, y: 200, z: 14 }, 20);

    expect(nearest).toBeDefined();
    expect(nearest?.building.id).toBe("library");
    expect(nearest?.distance).toBeCloseTo(Math.sqrt(20));
    expect(findNearestBuilding(sampleCampus, { x: 1000, y: 64, z: 1000 }, 20)).toBeUndefined();
  });

  it("ignores buildings without Minecraft coordinates", () => {
    expect(
      findNearestBuilding(
        {
          buildings: [
            { id: "unknown", name: "Unknown" },
            { id: "known", name: "Known", mc: { x: 10, z: 10 } }
          ],
          roads: []
        },
        { x: 10, z: 10 }
      )?.building.id
    ).toBe("known");
  });
});
