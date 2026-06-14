import { describe, expect, it } from "vitest";
import { findRoute, type CampusGraph } from "../src/index";
import { formatWaypointPath, routeToWaypoints } from "../src/minecraft/waypoints";

const campus: CampusGraph = {
  buildings: [
    { id: "library", name: "Library", mc: { x: 0, y: 64, z: 0 } },
    { id: "j-building", name: "J Building", mc: { x: 100, y: 65, z: 10 } },
    { id: "canteen", name: "Canteen", mc: { x: 200, y: 64, z: 20 } }
  ],
  roads: [
    { from: "library", to: "j-building", distance: 100, time: 2 },
    { from: "j-building", to: "canteen", distance: 100, time: 2 }
  ]
};

describe("routeToWaypoints", () => {
  it("converts each route building into an ordered Minecraft waypoint", () => {
    const route = findRoute(campus, "Library", "Canteen", "distance");

    expect(routeToWaypoints(route)).toEqual([
      { name: "Library", id: "library", x: 0, y: 64, z: 0 },
      { name: "J Building", id: "j-building", x: 100, y: 65, z: 10 },
      { name: "Canteen", id: "canteen", x: 200, y: 64, z: 20 }
    ]);
  });

  it("fails early when a route building has no Minecraft coordinate", () => {
    const route = findRoute(
      {
        buildings: [
          { id: "library", name: "Library", mc: { x: 0, y: 64, z: 0 } },
          { id: "unknown", name: "Unsurveyed" }
        ],
        roads: [{ from: "library", to: "unknown", distance: 10 }]
      },
      "Library",
      "Unsurveyed",
      "distance"
    );

    expect(() => routeToWaypoints(route)).toThrow("MC");
  });

  it("includes intermediate road path coordinates between buildings", () => {
    const route = findRoute(
      {
        buildings: [
          { id: "a", name: "A", mc: { x: 0, y: 64, z: 0 } },
          { id: "b", name: "B", mc: { x: 30, y: 64, z: 0 } }
        ],
        roads: [
          {
            from: "a",
            to: "b",
            distance: 30,
            path: [
              { x: 10, y: 64, z: 3 },
              { x: 20, y: 64, z: 3 }
            ]
          }
        ]
      },
      "a",
      "b",
      "distance"
    );

    expect(
      routeToWaypoints(route).map((waypoint) => `${waypoint.name}:${waypoint.x},${waypoint.y},${waypoint.z}`)
    ).toEqual(["A:0,64,0", "a->b#1:10,64,3", "a->b#2:20,64,3", "B:30,64,0"]);
  });

  it("reverses intermediate road path coordinates when traveling backward on a bidirectional road", () => {
    const route = findRoute(
      {
        buildings: [
          { id: "a", name: "A", mc: { x: 0, y: 64, z: 0 } },
          { id: "b", name: "B", mc: { x: 30, y: 64, z: 0 } }
        ],
        roads: [
          {
            from: "a",
            to: "b",
            distance: 30,
            path: [
              { x: 10, y: 64, z: 3 },
              { x: 20, y: 64, z: 3 }
            ]
          }
        ]
      },
      "b",
      "a",
      "distance"
    );

    expect(
      routeToWaypoints(route).map((waypoint) => `${waypoint.name}:${waypoint.x},${waypoint.y},${waypoint.z}`)
    ).toEqual(["B:30,64,0", "b->a#1:20,64,3", "b->a#2:10,64,3", "A:0,64,0"]);
  });
});

describe("formatWaypointPath", () => {
  it("formats waypoints for chat/debug output", () => {
    const route = findRoute(campus, "Library", "Canteen", "distance");

    expect(formatWaypointPath(routeToWaypoints(route))).toBe(
      "Library(0,64,0) -> J Building(100,65,10) -> Canteen(200,64,20)"
    );
  });
});
