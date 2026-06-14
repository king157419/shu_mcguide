import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findRoute } from "../src/index";
import { loadCampusFile, parseCampus } from "../src/campus-data";

const validCampusJson = {
  buildings: [
    { id: "library", name: "图书馆", aliases: ["library"], mc: { x: 0, y: 64, z: 0 } },
    { id: "j-building", name: "J楼", aliases: ["教学楼"], mc: { x: 100, y: 64, z: 0 } },
    { id: "canteen", name: "食堂", aliases: ["餐厅"], mc: { x: 220, y: 64, z: 40 } }
  ],
  roads: [
    { from: "library", to: "j-building", distance: 230, time: 4 },
    { from: "j-building", to: "canteen", distance: 180, time: 3 }
  ]
};

describe("parseCampus", () => {
  it("accepts valid campus JSON and preserves aliases for routing", () => {
    const campus = parseCampus(validCampusJson);

    const route = findRoute(campus, "library", "餐厅", "distance");

    expect(route.total).toBe(410);
    expect(route.path.map((building) => building.name)).toEqual(["图书馆", "J楼", "食堂"]);
  });

  it("rejects duplicate building ids", () => {
    expect(() =>
      parseCampus({
        buildings: [
          { id: "library", name: "图书馆" },
          { id: "library", name: "另一个图书馆" }
        ],
        roads: []
      })
    ).toThrow("建筑编号重复：library");
  });

  it("rejects roads whose endpoints do not exist", () => {
    expect(() =>
      parseCampus({
        buildings: [{ id: "library", name: "图书馆" }],
        roads: [{ from: "library", to: "ghost", distance: 50 }]
      })
    ).toThrow("道路端点不存在：library -> ghost");
  });

  it("rejects non-positive road weights", () => {
    expect(() =>
      parseCampus({
        buildings: [
          { id: "library", name: "图书馆" },
          { id: "canteen", name: "食堂" }
        ],
        roads: [{ from: "library", to: "canteen", distance: 0 }]
      })
    ).toThrow("道路距离必须为正数：library -> canteen");
  });

  it("preserves road path waypoints for Minecraft navigation", () => {
    const campus = parseCampus({
      buildings: [
        { id: "library", name: "Library" },
        { id: "canteen", name: "Canteen" }
      ],
      roads: [
        {
          from: "library",
          to: "canteen",
          distance: 100,
          path: [
            { x: 10, y: 64, z: 5 },
            { x: 40, y: 65, z: 10 }
          ]
        }
      ]
    });

    expect(campus.roads[0].path).toEqual([
      { x: 10, y: 64, z: 5 },
      { x: 40, y: 65, z: 10 }
    ]);
  });

  it("rejects road path waypoints without y coordinates", () => {
    expect(() =>
      parseCampus({
        buildings: [
          { id: "library", name: "Library" },
          { id: "canteen", name: "Canteen" }
        ],
        roads: [
          {
            from: "library",
            to: "canteen",
            distance: 100,
            path: [{ x: 10, z: 5 }]
          }
        ]
      })
    ).toThrow("道路路径点格式错误：library -> canteen 的 path[0] 必须包含数字 x、y、z");
  });
});

describe("loadCampusFile", () => {
  it("loads JSON files that start with a UTF-8 BOM", () => {
    const dir = mkdtempSync(join(tmpdir(), "campus-nav-"));
    const filePath = join(dir, "campus.json");
    writeFileSync(filePath, `\uFEFF${JSON.stringify({ buildings: [], roads: [] })}`, "utf8");

    expect(loadCampusFile(filePath)).toEqual({ buildings: [], roads: [] });
  });

  it("loads campus data from a JSON file", () => {
    const dir = mkdtempSync(join(tmpdir(), "campus-nav-"));
    const filePath = join(dir, "campus.json");
    writeFileSync(filePath, JSON.stringify(validCampusJson), "utf8");

    const campus = loadCampusFile(filePath);

    expect(campus.buildings).toHaveLength(3);
    expect(findRoute(campus, "图书馆", "食堂", "time").total).toBe(7);
  });

  it("loads the SHU Baoshan sample data used by the coursework demo", () => {
    const campus = loadCampusFile("data/shu-baoshan.sample.json");

    const route = findRoute(campus, "图书馆", "东区食堂", "distance");

    expect(route.path.length).toBeGreaterThan(2);
    expect(route.total).toBeGreaterThan(0);
  });
});
