import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadOrCreateCampusFile, writeCampusFile } from "../src/campus-file";

describe("campus file helpers", () => {
  it("creates an empty campus when the file does not exist", () => {
    const file = join(mkdtempSync(join(tmpdir(), "campus-file-")), "new.json");

    expect(loadOrCreateCampusFile(file)).toEqual({ buildings: [], roads: [] });
  });

  it("writes a stable JSON file", () => {
    const file = join(mkdtempSync(join(tmpdir(), "campus-file-")), "campus.json");

    writeCampusFile(file, {
      buildings: [
        { id: "z", name: "Z楼" },
        { id: "a", name: "A楼" }
      ],
      roads: []
    });

    const raw = readFileSync(file, "utf8");
    expect(raw).toContain('"id": "a"');
    expect(raw.indexOf('"id": "a"')).toBeLessThan(raw.indexOf('"id": "z"'));
  });

  it("atomically replaces an existing campus file without leaving temp files", () => {
    const directory = mkdtempSync(join(tmpdir(), "campus-file-"));
    const file = join(directory, "campus.json");
    writeCampusFile(file, { buildings: [{ id: "old", name: "Old" }], roads: [] });

    writeCampusFile(file, { buildings: [{ id: "new", name: "New" }], roads: [] });

    expect(existsSync(file)).toBe(true);
    expect(JSON.parse(readFileSync(file, "utf8")).buildings[0].id).toBe("new");
    expect(readdirSync(directory)).toEqual(["campus.json"]);
  });
});
