import { describe, expect, it } from "vitest";
import type { CampusGraph } from "../src/index";
import { applySurveyChatCommand, parseSurveyChatCommand } from "../src/minecraft/survey-chat";

const baseCampus: CampusGraph = {
  buildings: [
    { id: "library", name: "Library", mc: { x: 0, y: 64, z: 0 } },
    { id: "canteen", name: "Canteen", mc: { x: 100, y: 64, z: 0 } }
  ],
  roads: []
};

const campusWithRoad: CampusGraph = {
  ...baseCampus,
  roads: [{ from: "library", to: "canteen", distance: 120, time: 2 }]
};

describe("parseSurveyChatCommand", () => {
  it("parses a building mark command", () => {
    expect(parseSurveyChatCommand("mark-building admin Admin aliases=office,main-office")).toEqual({
      type: "building",
      id: "admin",
      name: "Admin",
      aliases: ["office", "main-office"]
    });
  });

  it("parses a road command", () => {
    expect(parseSurveyChatCommand("mark-road library canteen 120 2")).toEqual({
      type: "road",
      from: "library",
      to: "canteen",
      distance: 120,
      time: 2,
      path: undefined
    });
  });

  it("parses a road command with intermediate path coordinates", () => {
    expect(parseSurveyChatCommand("mark-road library canteen 120 path=10,64,5;20,64,15")).toEqual({
      type: "road",
      from: "library",
      to: "canteen",
      distance: 120,
      time: undefined,
      path: [
        { x: 10, y: 64, z: 5 },
        { x: 20, y: 64, z: 15 }
      ]
    });
  });

  it("parses a road path point command", () => {
    expect(parseSurveyChatCommand("mark-road-point library canteen")).toEqual({
      type: "roadPathPoint",
      from: "library",
      to: "canteen"
    });
  });

  it("parses a current-position command", () => {
    expect(parseSurveyChatCommand("pos")).toEqual({ type: "position" });
  });

  it("ignores unrelated chat", () => {
    expect(parseSurveyChatCommand("navigate library canteen")).toBeUndefined();
  });
});

describe("applySurveyChatCommand", () => {
  it("records a building at the player's rounded position", () => {
    const result = applySurveyChatCommand(baseCampus, "mark-building admin Admin", {
      x: 12.4,
      y: 64.9,
      z: -20.2
    });

    expect(result.handled).toBe(true);
    expect(result.reply).toContain("Admin");
    expect(result.reply).toContain("12,65,-20");
    expect(result.campus?.buildings.find((building) => building.id === "admin")).toMatchObject({
      id: "admin",
      name: "Admin",
      mc: { x: 12, y: 65, z: -20 }
    });
  });

  it("requires player position for building recording", () => {
    expect(() => applySurveyChatCommand(baseCampus, "mark-building admin Admin")).toThrow();
  });

  it("records a road", () => {
    const result = applySurveyChatCommand(baseCampus, "mark-road library canteen 120 2");

    expect(result.reply).toContain("library -> canteen");
    expect(result.campus?.roads).toEqual([{ from: "library", to: "canteen", distance: 120, time: 2 }]);
  });

  it("records a road with path coordinates", () => {
    const result = applySurveyChatCommand(baseCampus, "mark-road library canteen 120 path=10,64,5;20,64,15");

    expect(result.campus?.roads[0].path).toEqual([
      { x: 10, y: 64, z: 5 },
      { x: 20, y: 64, z: 15 }
    ]);
  });

  it("appends the player's rounded position to an existing road path", () => {
    const result = applySurveyChatCommand(campusWithRoad, "mark-road-point library canteen", {
      x: 10.4,
      y: 64.7,
      z: 5.2
    });

    expect(result.reply).toContain("library -> canteen");
    expect(result.campus?.roads[0].path).toEqual([{ x: 10, y: 65, z: 5 }]);
  });

  it("reports current position without changing the campus", () => {
    const result = applySurveyChatCommand(baseCampus, "pos", { x: 1.2, y: 65.6, z: 3.8 });

    expect(result.handled).toBe(true);
    expect(result.reply).toContain("1,66,4");
    expect(result.campus).toBeUndefined();
  });
});
