import type { CampusGraph } from "../index";
import { loadCampusFile } from "../campus-data";

export interface CampusRepository {
  snapshot(): CampusGraph;
}

export class StaticCampusRepository implements CampusRepository {
  constructor(private readonly campus: CampusGraph) {}

  snapshot(): CampusGraph {
    return structuredClone(this.campus);
  }
}

export class FileCampusRepository implements CampusRepository {
  constructor(private readonly filePath: string) {}

  snapshot(): CampusGraph {
    return loadCampusFile(this.filePath);
  }
}
