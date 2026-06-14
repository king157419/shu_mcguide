import { renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadCampusFile, parseCampus } from "./campus-data";
import { sortCampusForStableFile } from "./campus-editor";
import type { CampusGraph } from "./index";

export function loadOrCreateCampusFile(filePath: string): CampusGraph {
  try {
    return loadCampusFile(filePath);
  } catch (error) {
    if (error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT") {
      return parseCampus({ buildings: [], roads: [] });
    }
    throw error;
  }
}

export function writeCampusFile(filePath: string, campus: CampusGraph): void {
  const temporaryPath = join(dirname(filePath), `.${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`);
  try {
    writeFileSync(temporaryPath, `${JSON.stringify(sortCampusForStableFile(campus), null, 2)}\n`, "utf8");
    renameSync(temporaryPath, filePath);
  } finally {
    rmSync(temporaryPath, { force: true });
  }
}
