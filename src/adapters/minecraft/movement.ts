import { MovementFailure, type GuideConnectivity } from "../../application/contracts";
import type {
  LocatedPosition,
  MovementOptions,
  MovementPort
} from "../../ports/movement";
import type { Waypoint } from "../../minecraft/waypoints";

type PositionSurface = {
  x: number;
  y: number;
  z: number;
};

type EntitySurface = {
  position: PositionSurface;
};

export type PathfinderSurface = {
  goto(goal: unknown): Promise<void>;
  setGoal(goal: unknown | null, dynamic?: boolean): void;
  setMovements?(movements: unknown): void;
  stop(): void;
};

export type MineflayerBotSurface = {
  entity?: EntitySurface;
  game?: {
    dimension?: string;
  };
  players?: Record<string, { entity?: EntitySurface } | undefined>;
  pathfinder: PathfinderSurface;
};

export type MineflayerGoalConstructors = {
  GoalNear: new (x: number, y: number, z: number, range: number) => unknown;
  GoalFollow: new (entity: EntitySurface, range: number) => unknown;
};

export type MineflayerMovementOptions = {
  bot: MineflayerBotSurface;
  goals: MineflayerGoalConstructors;
  connectivity?: (bot: MineflayerBotSurface) => GuideConnectivity;
  waypointRange?: number;
  followRange?: number;
  followPollMs?: number;
  // 真实世界出生点常离起点上千格，跨整张图寻路会因区块未加载而失败。
  // approachLand 注入后，行走第一个路点前若 Bot 离它过远，先执行一次「落地」（高空 tp→等区块
  // 加载→采真实地表→落地）把 Bot 稳稳放到起点再寻路。测试不注入则整段落地被跳过，行为不变。
  approachLand?: (waypoint: Waypoint) => Promise<void>;
  approachThreshold?: number;
};

type ActiveOperation = {
  cancel(): void;
};

const RETRYABLE_NAMES = new Set(["NoPath", "Timeout"]);
const CANCELLED_NAMES = new Set(["AbortError", "PathStopped"]);

export class MineflayerMovementAdapter implements MovementPort {
  private readonly bot: MineflayerBotSurface;
  private readonly goals: MineflayerGoalConstructors;
  private readonly readConnectivity: (bot: MineflayerBotSurface) => GuideConnectivity;
  private readonly waypointRange: number;
  private readonly followRange: number;
  private readonly followPollMs: number;
  private readonly approachLand?: (waypoint: Waypoint) => Promise<void>;
  private readonly approachThreshold: number;
  private active?: ActiveOperation;

  constructor(options: MineflayerMovementOptions) {
    this.bot = options.bot;
    this.goals = options.goals;
    this.readConnectivity =
      options.connectivity ?? ((bot) => (bot.entity ? "connected" : "disconnected"));
    this.waypointRange = options.waypointRange ?? 2;
    this.followRange = options.followRange ?? 2;
    this.followPollMs = options.followPollMs ?? 250;
    this.approachLand = options.approachLand;
    this.approachThreshold = options.approachThreshold ?? 64;
  }

  connectivity(): GuideConnectivity {
    return this.readConnectivity(this.bot);
  }

  async currentPosition(): Promise<LocatedPosition | undefined> {
    return this.locate(this.bot.entity);
  }

  async playerPosition(player: string): Promise<LocatedPosition | undefined> {
    return this.locate(this.bot.players?.[player]?.entity);
  }

  async navigateWaypoints(waypoints: Waypoint[], options: MovementOptions): Promise<void> {
    this.ensureConnected();
    const operation = this.beginOperation(options.signal);

    try {
      for (const [index, waypoint] of waypoints.entries()) {
        validateWaypoint(waypoint);
        if (options.approach && index === 0) {
          await this.approachIfDistant(waypoint);
        }
        const goal = new this.goals.GoalNear(
          waypoint.x,
          waypoint.y,
          waypoint.z,
          this.waypointRange
        );
        await operation.race(this.bot.pathfinder.goto(goal));
        options.onWaypoint?.(waypoint, index);
      }
    } catch (error) {
      throw toMovementFailure(error, options.signal);
    } finally {
      operation.finish();
    }
  }

  async followPlayer(player: string, options: { signal: AbortSignal }): Promise<void> {
    this.ensureConnected();
    const entity = this.bot.players?.[player]?.entity;
    if (!entity) {
      throw new MovementFailure("retryable", `Player is unavailable: ${player}`);
    }

    const initialDimension = this.bot.game?.dimension;
    const operation = this.beginOperation(options.signal);
    let poll: ReturnType<typeof setInterval> | undefined;

    try {
      this.bot.pathfinder.setGoal(new this.goals.GoalFollow(entity, this.followRange), true);
      const targetChanged = new Promise<never>((_resolve, reject) => {
        poll = setInterval(() => {
          const currentEntity = this.bot.players?.[player]?.entity;
          if (!currentEntity || currentEntity !== entity) {
            reject(new MovementFailure("retryable", `Player is unavailable: ${player}`));
          } else if (this.bot.game?.dimension !== initialDimension) {
            reject(new MovementFailure("retryable", `Player changed dimension: ${player}`));
          }
        }, this.followPollMs);
      });
      await operation.race(targetChanged);
    } catch (error) {
      throw toMovementFailure(error, options.signal);
    } finally {
      if (poll) {
        clearInterval(poll);
      }
      this.bot.pathfinder.setGoal(null);
      operation.finish();
    }
  }

  async stop(): Promise<void> {
    if (this.active) {
      this.active.cancel();
      return;
    }
    this.stopPathfinder();
  }

  private locate(entity: EntitySurface | undefined): LocatedPosition | undefined {
    if (!entity || !isPosition(entity.position)) {
      return undefined;
    }
    return {
      x: entity.position.x,
      y: entity.position.y,
      z: entity.position.z,
      dimension: this.bot.game?.dimension
    };
  }

  private ensureConnected(): void {
    if (this.connectivity() !== "connected") {
      throw new MovementFailure("terminal", "Minecraft bot is not connected");
    }
  }

  private beginOperation(signal: AbortSignal): {
    race<T>(promise: Promise<T>): Promise<T>;
    finish(): void;
  } {
    if (this.active) {
      throw new MovementFailure("terminal", "Minecraft movement is already active");
    }

    let rejectCancellation!: (error: MovementFailure) => void;
    let cancelled = false;
    const cancellation = new Promise<never>((_resolve, reject) => {
      rejectCancellation = reject;
    });
    const cancel = () => {
      if (cancelled) {
        return;
      }
      cancelled = true;
      this.stopPathfinder();
      rejectCancellation(new MovementFailure("cancelled", "Minecraft movement cancelled"));
    };
    const active = { cancel };
    this.active = active;
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) {
      cancel();
    }

    return {
      race: <T>(promise: Promise<T>) => Promise.race([promise, cancellation]),
      finish: () => {
        signal.removeEventListener("abort", cancel);
        if (this.active === active) {
          this.active = undefined;
        }
      }
    };
  }

  /**
   * 行走某路点前的「拉近」：仅当注入了 teleport 且 Bot 离目标水平距离超过阈值时，
   * 先 tp 到该路点（y 用已烘焙的地表高度 +1，落到地面上方），等区块加载后再寻路。
   * 第一段（出生点→起点）会触发 tp 跨过长距离；相邻路网点很近，不触发，保持连续行走。
   */
  private async approachIfDistant(waypoint: Waypoint): Promise<void> {
    if (!this.approachLand) {
      return;
    }
    const position = this.bot.entity?.position;
    if (
      position &&
      Math.hypot(position.x - waypoint.x, position.z - waypoint.z) <= this.approachThreshold
    ) {
      return;
    }
    await this.approachLand(waypoint);
  }

  private stopPathfinder(): void {
    this.bot.pathfinder.setGoal(null);
    this.bot.pathfinder.stop();
  }
}

export function toMovementFailure(error: unknown, signal?: AbortSignal): MovementFailure {
  if (error instanceof MovementFailure) {
    return error;
  }

  const source = error instanceof Error ? error : new Error(String(error));
  const normalized = `${source.name} ${source.message}`.toLowerCase();
  if (
    signal?.aborted ||
    CANCELLED_NAMES.has(source.name) ||
    normalized.includes("cancelled") ||
    normalized.includes("canceled")
  ) {
    return new MovementFailure("cancelled", source.message, { cause: source });
  }
  if (
    RETRYABLE_NAMES.has(source.name) ||
    normalized.includes("no path") ||
    normalized.includes("timeout") ||
    normalized.includes("timed out") ||
    normalized.includes("stuck")
  ) {
    return new MovementFailure("retryable", source.message, { cause: source });
  }
  return new MovementFailure("terminal", source.message, { cause: source });
}

function validateWaypoint(waypoint: Waypoint): void {
  if (!isPosition(waypoint)) {
    throw new MovementFailure("terminal", `Waypoint has invalid coordinates: ${waypoint.id}`);
  }
}

function isPosition(position: PositionSurface): boolean {
  return (
    Number.isFinite(position.x) &&
    Number.isFinite(position.y) &&
    Number.isFinite(position.z)
  );
}
