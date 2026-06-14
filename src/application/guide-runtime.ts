import type { CampusGraph, RouteResult } from "../index";
import type { Waypoint } from "../minecraft/waypoints";
import type { CampusRepository } from "../ports/campus-repository";
import { isMovementFailure, type LocatedPosition, type MovementPort } from "../ports/movement";
import {
  MovementFailure,
  type CommandContext,
  type GuideCommand,
  type GuideMode,
  type GuideState,
  type TourDefinition
} from "./contracts";
import { GuideEventBus } from "./events";
import { RouteService, type RoutePlan } from "./route-service";

export type GuideCommandResult = {
  ok: boolean;
  errorCode?: "movement_unavailable" | "cancelled" | "command_failed";
  message: string;
  route?: RouteResult;
  waypoints?: Waypoint[];
  state: GuideState;
};

type ActiveOperation = {
  generation: number;
  context: CommandContext;
  controller: AbortController;
  done: Promise<void>;
  resolveDone: () => void;
};

export type GuideRuntimeOptions = {
  repository: CampusRepository;
  movement?: MovementPort;
  events?: GuideEventBus;
  tours?: TourDefinition[];
  retryDelaysMs?: number[];
  maxOriginRadius?: number;
  campusDimension?: string;
  trimBuildingEndpoints?: boolean;
};

export class GuideRuntime {
  readonly events: GuideEventBus;
  private readonly routeService: RouteService;
  private readonly movement?: MovementPort;
  private readonly tours: Map<string, TourDefinition>;
  private readonly retryDelaysMs: number[];
  private state: GuideState;
  private active?: ActiveOperation;
  private generation = 0;
  private transition: Promise<void> = Promise.resolve();
  private readonly campusDimension: string;
  private readonly trimBuildingEndpoints: boolean;

  constructor(options: GuideRuntimeOptions) {
    this.movement = options.movement;
    this.events = options.events ?? new GuideEventBus();
    this.routeService = new RouteService(options.repository, options.maxOriginRadius);
    this.tours = new Map((options.tours ?? []).map((tour) => [tour.id, validateTour(tour)]));
    this.retryDelaysMs = options.retryDelaysMs ?? [250, 750];
    this.campusDimension = options.campusDimension ?? "overworld";
    this.trimBuildingEndpoints = options.trimBuildingEndpoints ?? false;
    this.state = {
      mode: "idle",
      connectivity: options.movement?.connectivity() ?? "control-only"
    };
  }

  status(): GuideState {
    return { ...this.state };
  }

  /** Bot 在 Minecraft 世界中的当前坐标（控制中心小地图用），control-only 模式下为 undefined。 */
  botPosition(): Promise<LocatedPosition | undefined> {
    return this.movement?.currentPosition() ?? Promise.resolve(undefined);
  }

  listTours(): TourDefinition[] {
    return [...this.tours.values()].map((tour) => structuredClone(tour));
  }

  async execute(
    command: GuideCommand,
    context: CommandContext,
    campusSnapshot?: CampusGraph
  ): Promise<GuideCommandResult> {
    if (command.type === "status") {
      return this.success("Guide status", undefined);
    }
    if (command.type === "navigate") {
      return this.previewRoute(command, context, campusSnapshot ?? this.routeService.snapshot());
    }
    if (command.type === "stop") {
      await this.stopActive(context);
      return this.success("Guide stopped", undefined);
    }
    if (!this.movement || this.movement.connectivity() !== "connected") {
      return this.failure("movement_unavailable", "Movement is unavailable in control-only mode");
    }

    if (command.type === "guide") {
      const campus = campusSnapshot ?? this.routeService.snapshot();
      return this.runMutating("navigating", context, async (signal) => {
        const plan = await this.planWithCurrentPosition(command, context, campus);
        await this.navigateWaypoints(this.walkableWaypoints(plan.waypoints), signal, context);
        this.publish(context, "arrived", `Arrived near ${plan.route.path.at(-1)?.name ?? command.to}`);
        return plan;
      });
    }

    if (command.type === "follow") {
      return this.runMutating("following", context, async (signal) => {
        await this.followWithRetry(command.player, signal, context);
        return undefined;
      });
    }

    const tour = this.tours.get(command.tourId);
    if (!tour) {
      return this.failure("command_failed", `Unknown tour: ${command.tourId}`);
    }
    const campus = campusSnapshot ?? this.routeService.snapshot();
    return this.runMutating("touring", context, async (signal) => {
      let lastPlan: RoutePlan | undefined;
      for (let index = 0; index < tour.stops.length - 1; index += 1) {
        if (signal.aborted) {
          throw new MovementFailure("cancelled", "Tour cancelled");
        }
        const plan = this.routeService.plan(
          {
            from: tour.stops[index],
            to: tour.stops[index + 1],
            metric: tour.metric
          },
          undefined,
          campus
        );
        this.publishRoute(context, plan);
        await this.navigateWaypoints(this.walkableWaypoints(plan.waypoints), signal, context);
        this.publish(context, "tour_stop", tour.announcements?.[tour.stops[index + 1]] ?? `Reached ${plan.route.path.at(-1)?.name}`);
        lastPlan = plan;
      }
      return lastPlan;
    });
  }

  private async previewRoute(
    command: Extract<GuideCommand, { type: "navigate" }>,
    context: CommandContext,
    campus: CampusGraph
  ): Promise<GuideCommandResult> {
    try {
      const plan = await this.planWithCurrentPosition(command, context, campus);
      return this.success("Route preview ready", plan);
    } catch (error) {
      return this.failure("command_failed", errorMessage(error));
    }
  }

  private async planWithCurrentPosition(
    command: Extract<GuideCommand, { type: "navigate" | "guide" }>,
    context: CommandContext,
    campus: CampusGraph
  ): Promise<RoutePlan> {
    const position = command.from ? undefined : await this.movement?.currentPosition();
    if (position?.dimension && position.dimension !== this.campusDimension) {
      throw new Error(
        `Cannot infer a campus route across dimensions: expected ${this.campusDimension}, received ${position.dimension}`
      );
    }
    const plan = this.routeService.plan(command, position, campus);
    this.publishRoute(context, plan);
    return plan;
  }

  private async runMutating(
    mode: GuideMode,
    context: CommandContext,
    work: (signal: AbortSignal) => Promise<RoutePlan | undefined>
  ): Promise<GuideCommandResult> {
    const operation = await this.prepareOperation(mode, context);
    let result: GuideCommandResult;
    try {
      const plan = await work(operation.controller.signal);
      result = this.success(`${mode} complete`, plan);
    } catch (error) {
      if (operation.controller.signal.aborted || (isMovementFailure(error) && error.kind === "cancelled")) {
        this.publish(context, "cancelled", `${mode} cancelled`);
        result = this.failure("cancelled", `${mode} cancelled`);
      } else {
        const message = errorMessage(error);
        this.state.lastError = message;
        this.publish(context, "operation_failed", message);
        result = this.failure("command_failed", message);
      }
    } finally {
      operation.resolveDone();
      if (this.active?.generation === operation.generation) {
        this.active = undefined;
        this.state = {
          ...this.state,
          mode: "idle",
          activeCommandId: undefined
        };
      }
    }
    return {
      ...result,
      state: this.status()
    };
  }

  private async prepareOperation(mode: GuideMode, context: CommandContext): Promise<ActiveOperation> {
    return this.withTransition(async () => {
      await this.cancelCurrent();
      const controller = new AbortController();
      let resolveDone: () => void = () => {};
      const done = new Promise<void>((resolve) => {
        resolveDone = resolve;
      });
      const operation: ActiveOperation = {
        generation: ++this.generation,
        context,
        controller,
        done,
        resolveDone
      };
      this.active = operation;
      this.state = {
        mode,
        connectivity: this.movement?.connectivity() ?? "control-only",
        activeCommandId: context.commandId
      };
      this.publish(context, "operation_started", `${mode} started`);
      return operation;
    });
  }

  private async stopActive(context: CommandContext): Promise<void> {
    await this.withTransition(async () => {
      await this.cancelCurrent();
      this.state = {
        ...this.state,
        mode: "idle",
        activeCommandId: undefined
      };
      this.publish(context, "stopped", "Guide stopped");
    });
  }

  private async cancelCurrent(): Promise<void> {
    const previous = this.active;
    if (!previous) {
      return;
    }
    previous.controller.abort();
    await this.movement?.stop();
    await previous.done;
  }

  /**
   * 行走路点：真实校园的命名建筑中心常落在 3D 楼体内/封闭低地，无法行走，
   * 所以带路只走「路网段」（去掉首尾建筑端点）；预览与事件仍用完整路线（含建筑）。
   * 默认关闭以保持示例校园与既有测试行为；真实运行（crazy）开启。
   */
  private walkableWaypoints(waypoints: Waypoint[]): Waypoint[] {
    if (this.trimBuildingEndpoints && waypoints.length > 2) {
      return waypoints.slice(1, -1);
    }
    return waypoints;
  }

  private async navigateWaypoints(
    waypoints: Waypoint[],
    signal: AbortSignal,
    context: CommandContext
  ): Promise<void> {
    for (const [index, waypoint] of waypoints.entries()) {
      await this.withRetry(
        () => this.movement!.navigateWaypoints([waypoint], { signal, approach: index === 0 }),
        signal,
        context,
        `waypoint ${waypoint.name}`
      );
    }
  }

  private async followWithRetry(player: string, signal: AbortSignal, context: CommandContext): Promise<void> {
    await this.withRetry(
      () => this.movement!.followPlayer(player, { signal }),
      signal,
      context,
      `player ${player}`
    );
  }

  private async withRetry(
    work: () => Promise<void>,
    signal: AbortSignal,
    context: CommandContext,
    label: string
  ): Promise<void> {
    for (let attempt = 0; ; attempt += 1) {
      if (signal.aborted) {
        throw new MovementFailure("cancelled", "Movement cancelled");
      }
      try {
        await work();
        return;
      } catch (error) {
        if (signal.aborted || (isMovementFailure(error) && error.kind === "cancelled")) {
          throw new MovementFailure("cancelled", "Movement cancelled", { cause: error });
        }
        if (!isMovementFailure(error) || error.kind !== "retryable" || attempt >= this.retryDelaysMs.length) {
          throw error;
        }
        this.publish(context, "movement_retry", `Retrying ${label}`, { attempt: attempt + 1 });
        await abortableDelay(this.retryDelaysMs[attempt], signal);
      }
    }
  }

  private publishRoute(context: CommandContext, plan: RoutePlan): void {
    this.publish(context, "route_decision", "Dijkstra route selected", {
      metric: plan.route.metric,
      total: plan.route.total,
      path: plan.route.path.map((building) => building.id),
      waypoints: plan.waypoints
    });
  }

  private publish(context: CommandContext, type: string, message: string, data?: unknown): void {
    this.events.publish({
      type,
      message,
      commandId: context.commandId,
      source: context.source,
      data
    });
  }

  private success(message: string, plan?: RoutePlan): GuideCommandResult {
    return {
      ok: true,
      message,
      route: plan?.route,
      waypoints: plan?.waypoints,
      state: this.status()
    };
  }

  private failure(errorCode: GuideCommandResult["errorCode"], message: string): GuideCommandResult {
    return {
      ok: false,
      errorCode,
      message,
      state: this.status()
    };
  }

  private async withTransition<T>(work: () => Promise<T>): Promise<T> {
    const result = this.transition.then(work, work);
    this.transition = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }
}

function validateTour(tour: TourDefinition): TourDefinition {
  if (tour.stops.length < 2) {
    throw new Error(`Tour must contain at least two stops: ${tour.id}`);
  }
  for (let index = 1; index < tour.stops.length; index += 1) {
    if (tour.stops[index] === tour.stops[index - 1]) {
      throw new Error(`Tour contains duplicate consecutive stop: ${tour.stops[index]}`);
    }
  }
  return structuredClone(tour);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function abortableDelay(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (milliseconds <= 0) {
    return signal.aborted
      ? Promise.reject(new MovementFailure("cancelled", "Movement cancelled"))
      : Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new MovementFailure("cancelled", "Movement cancelled"));
      },
      { once: true }
    );
  });
}
