import { readFileSync } from "node:fs";
import type { CampusGraph, RouteMetric } from "../index";
import type { TourDefinition } from "./contracts";

export function loadTourFile(filePath: string, campus: CampusGraph): TourDefinition[] {
  const raw = readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  return parseTours(JSON.parse(raw), campus);
}

export function parseTours(input: unknown, campus: CampusGraph): TourDefinition[] {
  if (!Array.isArray(input)) {
    throw new Error("Tour file must contain an array");
  }
  const buildingIds = new Set(campus.buildings.map((building) => building.id));
  const tourIds = new Set<string>();

  return input.map((value) => {
    if (!isObject(value) || !isNonEmptyString(value.id) || !isNonEmptyString(value.name)) {
      throw new Error("Every tour must contain non-empty id and name");
    }
    if (tourIds.has(value.id)) {
      throw new Error(`Duplicate tour id: ${value.id}`);
    }
    tourIds.add(value.id);
    if (!Array.isArray(value.stops) || value.stops.length < 2 || !value.stops.every(isNonEmptyString)) {
      throw new Error(`Tour must contain at least two stops: ${value.id}`);
    }
    for (let index = 0; index < value.stops.length; index += 1) {
      const stop = value.stops[index];
      if (!buildingIds.has(stop)) {
        throw new Error(`Unknown tour stop: ${stop}`);
      }
      if (index > 0 && stop === value.stops[index - 1]) {
        throw new Error(`Tour contains duplicate consecutive stop: ${stop}`);
      }
    }
    if (!isRouteMetric(value.metric)) {
      throw new Error(`Tour metric must be distance or time: ${value.id}`);
    }
    if (
      value.announcements !== undefined &&
      (!isObject(value.announcements) || !Object.values(value.announcements).every(isNonEmptyString))
    ) {
      throw new Error(`Tour announcements must be a string map: ${value.id}`);
    }

    return {
      id: value.id,
      name: value.name,
      stops: [...value.stops],
      metric: value.metric,
      announcements: value.announcements ? { ...value.announcements } as Record<string, string> : undefined
    };
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isRouteMetric(value: unknown): value is RouteMetric {
  return value === "distance" || value === "time";
}
