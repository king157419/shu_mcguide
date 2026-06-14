import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileCampusRepository, StaticCampusRepository } from "../src/ports/campus-repository";

describe("campus repositories", () => {
  it("static repository returns isolated snapshots", () => {
    const repository = new StaticCampusRepository({
      buildings: [{ id: "library", name: "Library" }],
      roads: []
    });

    const first = repository.snapshot();
    first.buildings[0].name = "Changed";

    expect(repository.snapshot().buildings[0].name).toBe("Library");
  });

  it("file repository reloads a fresh snapshot for each command", () => {
    const file = join(mkdtempSync(join(tmpdir(), "campus-repository-")), "campus.json");
    writeFileSync(file, JSON.stringify({ buildings: [{ id: "a", name: "A" }], roads: [] }), "utf8");
    const repository = new FileCampusRepository(file);

    expect(repository.snapshot().buildings[0].id).toBe("a");
    writeFileSync(file, JSON.stringify({ buildings: [{ id: "b", name: "B" }], roads: [] }), "utf8");
    expect(repository.snapshot().buildings[0].id).toBe("b");
  });
});
