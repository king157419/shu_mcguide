import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCampusFile } from "../src/campus-data";
import { parseSurveyArgs, runSurveyCommand } from "../src/survey-cli";

function tempCampusFile(): string {
  const dir = mkdtempSync(join(tmpdir(), "campus-survey-"));
  const file = join(dir, "campus.json");
  writeFileSync(file, JSON.stringify({ buildings: [], roads: [] }), "utf8");
  return file;
}

function addSurveyBuildings(file: string): void {
  runSurveyCommand([
    "building",
    "--data",
    file,
    "--id",
    "library",
    "--name",
    "Library",
    "--x",
    "0",
    "--y",
    "64",
    "--z",
    "0"
  ]);
  runSurveyCommand([
    "building",
    "--data",
    file,
    "--id",
    "canteen",
    "--name",
    "Canteen",
    "--x",
    "100",
    "--y",
    "64",
    "--z",
    "0"
  ]);
}

describe("parseSurveyArgs", () => {
  it("parses a building command", () => {
    expect(
      parseSurveyArgs([
        "building",
        "--data",
        "data/real-map.json",
        "--id",
        "library",
        "--name",
        "Library",
        "--x",
        "10",
        "--y",
        "64",
        "--z",
        "-20",
        "--aliases",
        "library,main-lib"
      ])
    ).toEqual({
      type: "building",
      dataFile: "data/real-map.json",
      id: "library",
      name: "Library",
      x: 10,
      y: 64,
      z: -20,
      aliases: ["library", "main-lib"]
    });
  });

  it("parses a road command", () => {
    expect(
      parseSurveyArgs([
        "road",
        "--data",
        "data/real-map.json",
        "--from",
        "library",
        "--to",
        "canteen",
        "--distance",
        "250",
        "--time",
        "4"
      ])
    ).toEqual({
      type: "road",
      dataFile: "data/real-map.json",
      from: "library",
      to: "canteen",
      distance: 250,
      time: 4,
      path: undefined
    });
  });

  it("parses a road command with intermediate path coordinates", () => {
    expect(
      parseSurveyArgs([
        "road",
        "--data",
        "data/real-map.json",
        "--from",
        "library",
        "--to",
        "canteen",
        "--distance",
        "250",
        "--path",
        "10,64,5;20,64,15"
      ])
    ).toEqual({
      type: "road",
      dataFile: "data/real-map.json",
      from: "library",
      to: "canteen",
      distance: 250,
      time: undefined,
      path: [
        { x: 10, y: 64, z: 5 },
        { x: 20, y: 64, z: 15 }
      ]
    });
  });
});

describe("runSurveyCommand", () => {
  it("writes a building into the selected campus file", () => {
    const file = tempCampusFile();

    const message = runSurveyCommand([
      "building",
      "--data",
      file,
      "--id",
      "library",
      "--name",
      "Library",
      "--x",
      "10",
      "--y",
      "64",
      "--z",
      "-20"
    ]);

    const campus = loadCampusFile(file);
    expect(message).toContain("Library");
    expect(campus.buildings[0]).toMatchObject({
      id: "library",
      name: "Library",
      mc: { x: 10, y: 64, z: -20 }
    });
  });

  it("writes a road into the selected campus file", () => {
    const file = tempCampusFile();
    addSurveyBuildings(file);

    const message = runSurveyCommand([
      "road",
      "--data",
      file,
      "--from",
      "library",
      "--to",
      "canteen",
      "--distance",
      "100",
      "--time",
      "2"
    ]);

    const campusJson = JSON.parse(readFileSync(file, "utf8"));
    expect(message).toContain("library -> canteen");
    expect(campusJson.roads).toEqual([{ from: "library", to: "canteen", distance: 100, time: 2 }]);
  });

  it("writes road path coordinates into the selected campus file", () => {
    const file = tempCampusFile();
    addSurveyBuildings(file);

    runSurveyCommand([
      "road",
      "--data",
      file,
      "--from",
      "library",
      "--to",
      "canteen",
      "--distance",
      "100",
      "--path",
      "10,64,5;20,64,15"
    ]);

    const campusJson = JSON.parse(readFileSync(file, "utf8"));
    expect(campusJson.roads[0].path).toEqual([
      { x: 10, y: 64, z: 5 },
      { x: 20, y: 64, z: 15 }
    ]);
  });
});
