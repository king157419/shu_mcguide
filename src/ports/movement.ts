import type { GuideConnectivity, MovementFailure } from "../application/contracts";
import type { MinecraftCoordinate } from "../index";
import type { Waypoint } from "../minecraft/waypoints";

export type LocatedPosition = MinecraftCoordinate & {
  dimension?: string;
};

export type MovementOptions = {
  signal: AbortSignal;
  onWaypoint?: (waypoint: Waypoint, index: number) => void;
  // 仅对路线第一个路点置 true：允许适配器先把 Bot 从无关的出生点拉到起点（如 tp 落地），
  // 之后的路点一律沿路寻路行走，避免整条路线变成一串瞬移。
  approach?: boolean;
};

export interface MovementPort {
  connectivity(): GuideConnectivity;
  currentPosition(): Promise<LocatedPosition | undefined>;
  playerPosition(player: string): Promise<LocatedPosition | undefined>;
  navigateWaypoints(waypoints: Waypoint[], options: MovementOptions): Promise<void>;
  followPlayer(player: string, options: { signal: AbortSignal }): Promise<void>;
  stop(): Promise<void>;
}

export function isMovementFailure(error: unknown): error is MovementFailure {
  return (
    error instanceof Error &&
    "kind" in error &&
    (error.kind === "cancelled" || error.kind === "retryable" || error.kind === "terminal")
  );
}
