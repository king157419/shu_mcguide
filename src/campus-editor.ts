import type { Building, CampusGraph, MinecraftCoordinate, Road } from "./index";

export function addOrUpdateBuilding(campus: CampusGraph, building: Building): CampusGraph {
  const buildings = campus.buildings.filter((candidate) => candidate.id !== building.id);
  return sortCampusForStableFile({
    buildings: [...buildings, cloneBuilding(building)],
    roads: campus.roads.map(cloneRoad)
  });
}

export function addRoad(campus: CampusGraph, road: Road): CampusGraph {
  validateRoad(campus, road);
  return sortCampusForStableFile({
    buildings: campus.buildings.map(cloneBuilding),
    roads: [...campus.roads.map(cloneRoad), cloneRoad(road)]
  });
}

export function appendRoadPathPoint(
  campus: CampusGraph,
  from: string,
  to: string,
  point: MinecraftCoordinate
): CampusGraph {
  validateCoordinate(point, `Road path point must contain numeric x, y, z: ${from} -> ${to}`);

  let appended = false;
  const roads = campus.roads.map((road) => {
    if (!appended && road.from === from && road.to === to) {
      appended = true;
      return {
        ...cloneRoad(road),
        path: [...(road.path?.map(cloneCoordinate) ?? []), cloneCoordinate(point)]
      };
    }
    return cloneRoad(road);
  });

  if (!appended) {
    throw new Error(`Road does not exist: ${from} -> ${to}`);
  }

  return sortCampusForStableFile({
    buildings: campus.buildings.map(cloneBuilding),
    roads
  });
}

export function sortCampusForStableFile(campus: CampusGraph): CampusGraph {
  return {
    buildings: [...campus.buildings].map(cloneBuilding).sort((left, right) => left.id.localeCompare(right.id)),
    roads: [...campus.roads].map(cloneRoad).sort(compareRoads)
  };
}

function validateRoad(campus: CampusGraph, road: Road): void {
  const ids = new Set(campus.buildings.map((building) => building.id));
  if (!ids.has(road.from) || !ids.has(road.to)) {
    throw new Error(`Road endpoint does not exist: ${road.from} -> ${road.to}`);
  }
  if (!Number.isFinite(road.distance) || road.distance <= 0) {
    throw new Error(`Road distance must be positive: ${road.from} -> ${road.to}`);
  }
  if (road.time !== undefined && (!Number.isFinite(road.time) || road.time <= 0)) {
    throw new Error(`Road time must be positive: ${road.from} -> ${road.to}`);
  }
  for (const point of road.path ?? []) {
    validateCoordinate(point, `Road path point must contain numeric x, y, z: ${road.from} -> ${road.to}`);
  }
}

function compareRoads(left: Road, right: Road): number {
  return (
    left.from.localeCompare(right.from) ||
    left.to.localeCompare(right.to) ||
    left.distance - right.distance ||
    (left.time ?? 0) - (right.time ?? 0)
  );
}

function cloneBuilding(building: Building): Building {
  return {
    ...building,
    aliases: building.aliases ? [...building.aliases] : undefined,
    mc: building.mc ? { ...building.mc } : undefined
  };
}

function cloneRoad(road: Road): Road {
  return {
    ...road,
    path: road.path ? road.path.map(cloneCoordinate) : undefined
  };
}

function cloneCoordinate(point: MinecraftCoordinate): MinecraftCoordinate {
  return { ...point };
}

function validateCoordinate(point: MinecraftCoordinate, message: string): void {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) {
    throw new Error(message);
  }
}
