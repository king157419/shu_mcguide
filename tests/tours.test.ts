import { describe, expect, it } from "vitest";
import { parseTours } from "../src/application/tours";
import type { CampusGraph } from "../src/index";

const campus: CampusGraph = {
  buildings: [
    { id: "library", name: "Library" },
    { id: "canteen", name: "Canteen" }
  ],
  roads: [{ from: "library", to: "canteen", distance: 100, time: 2 }]
};

describe("parseTours", () => {
  it("loads data-driven tour definitions", () => {
    expect(
      parseTours(
        [
          {
            id: "highlights",
            name: "Campus Highlights",
            stops: ["library", "canteen"],
            metric: "distance",
            announcements: { canteen: "Time for lunch" }
          }
        ],
        campus
      )
    ).toEqual([
      {
        id: "highlights",
        name: "Campus Highlights",
        stops: ["library", "canteen"],
        metric: "distance",
        announcements: { canteen: "Time for lunch" }
      }
    ]);
  });

  it("rejects unknown and duplicate consecutive stops", () => {
    expect(() =>
      parseTours([{ id: "bad", name: "Bad", stops: ["library", "ghost"], metric: "distance" }], campus)
    ).toThrow("Unknown tour stop: ghost");
    expect(() =>
      parseTours([{ id: "bad", name: "Bad", stops: ["library", "library"], metric: "distance" }], campus)
    ).toThrow("duplicate consecutive stop");
  });
});
