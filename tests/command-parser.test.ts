import { describe, expect, it } from "vitest";
import { parseGuideCommand } from "../src/application/command-parser";
import type { CampusGraph } from "../src/index";

const campus: CampusGraph = {
  buildings: [
    { id: "library", name: "Library", aliases: ["lib"] },
    { id: "canteen", name: "Canteen", aliases: ["food"] }
  ],
  roads: [{ from: "library", to: "canteen", distance: 100, time: 2 }]
};

describe("parseGuideCommand", () => {
  it("separates route preview from physical guidance", () => {
    expect(parseGuideCommand("nav library canteen", campus)).toEqual({
      type: "navigate",
      from: "library",
      to: "canteen",
      metric: "distance"
    });
    expect(parseGuideCommand("guide library canteen", campus)).toEqual({
      type: "guide",
      from: "library",
      to: "canteen",
      metric: "distance"
    });
  });

  it("parses follow, tour, stop, and status commands", () => {
    expect(parseGuideCommand("follow Steve", campus)).toEqual({ type: "follow", player: "Steve" });
    expect(parseGuideCommand("tour highlights", campus)).toEqual({ type: "tour", tourId: "highlights" });
    expect(parseGuideCommand("stop", campus)).toEqual({ type: "stop" });
    expect(parseGuideCommand("status", campus)).toEqual({ type: "status" });
  });

  it("treats natural-language route requests as previews by default", () => {
    expect(parseGuideCommand("show me the route from Library to Canteen", campus)).toEqual({
      type: "navigate",
      from: "library",
      to: "canteen",
      metric: "distance"
    });
  });

  it("treats explicit natural-language guidance as physical guidance", () => {
    expect(parseGuideCommand("guide me from Library to Canteen", campus)).toEqual({
      type: "guide",
      from: "library",
      to: "canteen",
      metric: "distance"
    });
  });

  it("returns undefined for unrelated text", () => {
    expect(parseGuideCommand("hello campus", campus)).toBeUndefined();
  });
});
