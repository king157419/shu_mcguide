import type { Building, MinecraftCoordinate, RouteResult, RouteSegment } from "../index";

export type Waypoint = {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
};

export function routeToWaypoints(route: RouteResult): Waypoint[] {
  if (route.segments.length === 0) {
    return route.path.map(buildingToWaypoint);
  }

  const waypoints: Waypoint[] = [buildingToWaypoint(route.segments[0].from)];
  for (const segment of route.segments) {
    waypoints.push(...roadPathToWaypoints(segment));
    waypoints.push(buildingToWaypoint(segment.to));
  }

  return waypoints;
}

export function formatWaypointPath(waypoints: Waypoint[]): string {
  return waypoints
    .map((waypoint) => `${waypoint.name}(${waypoint.x},${waypoint.y},${waypoint.z})`)
    .join(" -> ");
}

function buildingToWaypoint(building: Building): Waypoint {
  if (!building.mc || building.mc.y === undefined) {
    throw new Error(`建筑缺少 MC 坐标：${building.name}`);
  }

  return {
    id: building.id,
    name: building.name,
    x: building.mc.x,
    y: building.mc.y,
    z: building.mc.z
  };
}

function roadPathToWaypoints(segment: RouteSegment): Waypoint[] {
  const path = segment.road.path ?? [];
  const orderedPath = segment.reversed ? [...path].reverse() : path;
  return orderedPath.map((coordinate, index) =>
    coordinateToWaypoint(coordinate, {
      id: `${segment.from.id}->${segment.to.id}#${index + 1}`,
      name: `${segment.from.id}->${segment.to.id}#${index + 1}`
    })
  );
}

function coordinateToWaypoint(coordinate: MinecraftCoordinate, label: { id: string; name: string }): Waypoint {
  if (coordinate.y === undefined) {
    throw new Error(`道路路径点缺少 MC y 坐标：${label.name}`);
  }

  return {
    id: label.id,
    name: label.name,
    x: coordinate.x,
    y: coordinate.y,
    z: coordinate.z
  };
}
