import { findNearestBuilding, findRoute, type CampusGraph, type MinecraftCoordinate, type RouteResult } from "../index";
import { routeToWaypoints, type Waypoint } from "../minecraft/waypoints";
import type { CampusRepository } from "../ports/campus-repository";
import type { RouteCommand } from "./contracts";

export type RoutePlan = {
  campus: CampusGraph;
  route: RouteResult;
  waypoints: Waypoint[];
};

export class RouteService {
  constructor(
    private readonly repository: CampusRepository,
    private readonly maxOriginRadius = 96
  ) {}

  snapshot(): CampusGraph {
    return this.repository.snapshot();
  }

  plan(command: RouteCommand, originPosition?: MinecraftCoordinate, campus = this.repository.snapshot()): RoutePlan {
    const from = command.from ?? this.inferOrigin(campus, originPosition);
    const route = findRoute(campus, from, command.to, command.metric);
    return {
      campus,
      route,
      waypoints: routeToWaypoints(route)
    };
  }

  private inferOrigin(campus: CampusGraph, position?: MinecraftCoordinate): string {
    if (!position) {
      throw new Error("Cannot infer route origin without a player or bot position");
    }
    const nearest = findNearestBuilding(campus, position, this.maxOriginRadius);
    if (!nearest) {
      throw new Error(`No surveyed building is within ${this.maxOriginRadius} blocks`);
    }
    return nearest.building.id;
  }
}
