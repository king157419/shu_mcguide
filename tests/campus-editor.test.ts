import { describe, expect, it } from "vitest";
import {
  addOrUpdateBuilding,
  addRoad,
  appendRoadPathPoint,
  sortCampusForStableFile
} from "../src/campus-editor";
import type { CampusGraph } from "../src/index";

const baseCampus: CampusGraph = {
  buildings: [
    { id: "library", name: "Library", aliases: ["library"], mc: { x: 0, y: 64, z: 0 } },
    { id: "canteen", name: "Canteen", aliases: ["dining"], mc: { x: 200, y: 64, z: 0 } }
  ],
  roads: [{ from: "library", to: "canteen", distance: 300, time: 5 }]
};

describe("addOrUpdateBuilding", () => {
  it("adds a new building with aliases and Minecraft coordinates", () => {
    const updated = addOrUpdateBuilding(baseCampus, {
      id: "admin",
      name: "Admin",
      aliases: ["office"],
      mc: { x: -50, y: 65, z: 120 }
    });

    expect(updated.buildings).toContainEqual({
      id: "admin",
      name: "Admin",
      aliases: ["office"],
      mc: { x: -50, y: 65, z: 120 }
    });
    expect(baseCampus.buildings).toHaveLength(2);
  });

  it("updates an existing building without duplicating it", () => {
    const updated = addOrUpdateBuilding(baseCampus, {
      id: "library",
      name: "Main Library",
      aliases: ["library", "main-lib"],
      mc: { x: 10, y: 70, z: 20 }
    });

    expect(updated.buildings).toHaveLength(2);
    expect(updated.buildings.find((building) => building.id === "library")).toEqual({
      id: "library",
      name: "Main Library",
      aliases: ["library", "main-lib"],
      mc: { x: 10, y: 70, z: 20 }
    });
  });
});

describe("addRoad", () => {
  it("adds a road between existing buildings", () => {
    const updated = addRoad(baseCampus, {
      from: "library",
      to: "canteen",
      distance: 280,
      time: 4
    });

    expect(updated.roads).toContainEqual({
      from: "library",
      to: "canteen",
      distance: 280,
      time: 4
    });
  });

  it("preserves road path waypoints when adding a road", () => {
    const updated = addRoad(baseCampus, {
      from: "library",
      to: "canteen",
      distance: 280,
      path: [{ x: 10, y: 64, z: 5 }]
    });

    expect(updated.roads.find((road) => road.distance === 280)?.path).toEqual([{ x: 10, y: 64, z: 5 }]);
  });

  it("rejects roads with unknown endpoints", () => {
    expect(() =>
      addRoad(baseCampus, {
        from: "library",
        to: "ghost",
        distance: 100
      })
    ).toThrow("library -> ghost");
  });

  it("rejects non-positive distance", () => {
    expect(() =>
      addRoad(baseCampus, {
        from: "library",
        to: "canteen",
        distance: -1
      })
    ).toThrow("library -> canteen");
  });
});

describe("appendRoadPathPoint", () => {
  it("appends a Minecraft coordinate to the selected road path", () => {
    const updated = appendRoadPathPoint(baseCampus, "library", "canteen", { x: 10, y: 64, z: 5 });

    expect(updated.roads[0].path).toEqual([{ x: 10, y: 64, z: 5 }]);
  });

  it("preserves existing path points while appending a new one", () => {
    const updated = appendRoadPathPoint(
      {
        ...baseCampus,
        roads: [
          {
            from: "library",
            to: "canteen",
            distance: 300,
            time: 5,
            path: [{ x: 10, y: 64, z: 5 }]
          }
        ]
      },
      "library",
      "canteen",
      { x: 20, y: 65, z: 15 }
    );

    expect(updated.roads[0].path).toEqual([
      { x: 10, y: 64, z: 5 },
      { x: 20, y: 65, z: 15 }
    ]);
  });

  it("rejects an unknown road", () => {
    expect(() => appendRoadPathPoint(baseCampus, "canteen", "library", { x: 10, y: 64, z: 5 })).toThrow(
      "canteen -> library"
    );
  });
});

describe("sortCampusForStableFile", () => {
  it("sorts buildings and roads for predictable diffs", () => {
    const sorted = sortCampusForStableFile({
      buildings: [
        { id: "z", name: "Z" },
        { id: "a", name: "A" }
      ],
      roads: [
        { from: "z", to: "a", distance: 2 },
        { from: "a", to: "z", distance: 1 }
      ]
    });

    expect(sorted.buildings.map((building) => building.id)).toEqual(["a", "z"]);
    expect(sorted.roads.map((road) => `${road.from}->${road.to}:${road.distance}`)).toEqual([
      "a->z:1",
      "z->a:2"
    ]);
  });
});
