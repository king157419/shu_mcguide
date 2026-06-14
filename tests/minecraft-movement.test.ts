import { describe, expect, it } from "vitest";
import { MovementFailure } from "../src/application/contracts";
import {
  MineflayerMovementAdapter,
  type MineflayerBotSurface,
  type PathfinderSurface
} from "../src/adapters/minecraft/movement";
import { startMineflayerMovement } from "../src/adapters/minecraft/lifecycle";
import type { Waypoint } from "../src/minecraft/waypoints";

class GoalNear {
  constructor(
    readonly x: number,
    readonly y: number,
    readonly z: number,
    readonly range: number
  ) {}
}

class GoalFollow {
  constructor(
    readonly entity: unknown,
    readonly range: number
  ) {}
}

function createHarness() {
  const goals: unknown[] = [];
  const pathfinder: PathfinderSurface = {
    goto: async (goal) => {
      goals.push(goal);
    },
    setGoal: () => undefined,
    stop: () => undefined
  };
  const bot: MineflayerBotSurface = {
    entity: { position: { x: 1, y: 64, z: 2 } },
    game: { dimension: "overworld" },
    players: {},
    pathfinder
  };
  const movement = new MineflayerMovementAdapter({
    bot,
    goals: { GoalNear, GoalFollow },
    followPollMs: 1
  });

  return { bot, goals, movement, pathfinder };
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("Condition was not reached");
}

describe("MineflayerMovementAdapter", () => {
  it("reports connectivity and located bot/player positions", async () => {
    const { bot, movement } = createHarness();
    bot.players!.Alex = { entity: { position: { x: 8, y: 65, z: 9 } } };

    expect(movement.connectivity()).toBe("connected");
    expect(await movement.currentPosition()).toEqual({
      x: 1,
      y: 64,
      z: 2,
      dimension: "overworld"
    });
    expect(await movement.playerPosition("Alex")).toEqual({
      x: 8,
      y: 65,
      z: 9,
      dimension: "overworld"
    });
    expect(await movement.playerPosition("Missing")).toBeUndefined();

    bot.entity = undefined;
    expect(movement.connectivity()).toBe("disconnected");
    expect(await movement.currentPosition()).toBeUndefined();
  });

  it("navigates every waypoint in exact order and reports arrivals", async () => {
    const { goals, movement } = createHarness();
    const arrivals: Array<[string, number]> = [];
    const waypoints: Waypoint[] = [
      { id: "a", name: "A", x: 1, y: 64, z: 2 },
      { id: "road", name: "Road", x: 5, y: 64, z: 6 },
      { id: "b", name: "B", x: 9, y: 65, z: 10 }
    ];

    await movement.navigateWaypoints(waypoints, {
      signal: new AbortController().signal,
      onWaypoint: (waypoint, index) => arrivals.push([waypoint.id, index])
    });

    expect(goals).toEqual([
      new GoalNear(1, 64, 2, 2),
      new GoalNear(5, 64, 6, 2),
      new GoalNear(9, 65, 10, 2)
    ]);
    expect(arrivals).toEqual([
      ["a", 0],
      ["road", 1],
      ["b", 2]
    ]);
  });

  it("stops active navigation and maps it to a cancelled movement failure", async () => {
    const { movement, pathfinder } = createHarness();
    let stopCalls = 0;
    pathfinder.goto = async () => new Promise<void>(() => undefined);
    pathfinder.stop = () => {
      stopCalls += 1;
    };

    const navigation = movement.navigateWaypoints(
      [{ id: "a", name: "A", x: 1, y: 64, z: 2 }],
      { signal: new AbortController().signal }
    );
    await movement.stop();

    await expect(navigation).rejects.toMatchObject({ kind: "cancelled" });
    expect(stopCalls).toBe(1);
  });

  it("follows a player dynamically until abort and rejects disappearance or dimension changes", async () => {
    const { bot, movement, pathfinder } = createHarness();
    const target = { position: { x: 8, y: 65, z: 9 } };
    bot.players!.Alex = { entity: target };
    const dynamicGoals: Array<{ goal: unknown; dynamic?: boolean }> = [];
    pathfinder.setGoal = (goal, dynamic) => {
      dynamicGoals.push({ goal, dynamic });
    };

    const controller = new AbortController();
    const following = movement.followPlayer("Alex", { signal: controller.signal });
    await waitFor(() => dynamicGoals.length === 1);
    controller.abort();

    await expect(following).rejects.toMatchObject({ kind: "cancelled" });
    expect(dynamicGoals[0]).toEqual({ goal: new GoalFollow(target, 2), dynamic: true });
    expect(dynamicGoals.at(-1)).toEqual({ goal: null, dynamic: undefined });

    await expect(
      movement.followPlayer("Missing", { signal: new AbortController().signal })
    ).rejects.toMatchObject({ kind: "retryable" });

    bot.players!.Alex = { entity: target };
    const changedDimension = movement.followPlayer("Alex", {
      signal: new AbortController().signal
    });
    await waitFor(() => dynamicGoals.length >= 3);
    bot.game!.dimension = "the_nether";

    await expect(changedDimension).rejects.toMatchObject({ kind: "retryable" });
  });

  it("maps pathfinder failures by kind without leaking integration errors", async () => {
    const { movement, pathfinder } = createHarness();
    const waypoint = [{ id: "a", name: "A", x: 1, y: 64, z: 2 }];

    pathfinder.goto = async () => {
      const error = new Error("No path to the goal");
      error.name = "NoPath";
      throw error;
    };
    await expect(
      movement.navigateWaypoints(waypoint, { signal: new AbortController().signal })
    ).rejects.toMatchObject({ kind: "retryable" });

    pathfinder.goto = async () => {
      throw new Error("programmer error");
    };
    await expect(
      movement.navigateWaypoints(waypoint, { signal: new AbortController().signal })
    ).rejects.toEqual(expect.objectContaining<Partial<MovementFailure>>({ kind: "terminal" }));
  });

  it("rejects malformed coordinates as terminal failures before pathfinding", async () => {
    const { movement } = createHarness();

    await expect(
      movement.navigateWaypoints(
        [{ id: "bad", name: "Bad", x: Number.NaN, y: 64, z: 2 }],
        { signal: new AbortController().signal }
      )
    ).rejects.toMatchObject({ kind: "terminal" });
  });

  it("starts and stops a lazy injectable Mineflayer lifecycle handle", async () => {
    const listeners = new Map<string, Array<(...args: any[]) => void>>();
    let loadedPlugin: unknown;
    let configuredMovements: unknown;
    let quitCalls = 0;
    const { bot, pathfinder } = createHarness();
    const lifecycleBot = Object.assign(bot, {
      chat() {},
      on(event: string, listener: (...args: any[]) => void) {
        const eventListeners = listeners.get(event) ?? [];
        eventListeners.push(listener);
        listeners.set(event, eventListeners);
      },
      loadPlugin(plugin: unknown) {
        loadedPlugin = plugin;
      },
      once(event: string, listener: (...args: any[]) => void) {
        const eventListeners = listeners.get(event) ?? [];
        eventListeners.push(listener);
        listeners.set(event, eventListeners);
      },
      removeListener(event: string, listener: (...args: any[]) => void) {
        listeners.set(event, (listeners.get(event) ?? []).filter((item) => item !== listener));
      },
      quit() {
        quitCalls += 1;
      }
    });
    pathfinder.setMovements = (movements) => {
      configuredMovements = movements;
    };
    const plugin = () => undefined;
    const movementConfig = { canDig: false };

    const starting = startMineflayerMovement(
      { bot: { username: "CampusGuide" }, followPollMs: 1 },
      async () => ({
        createBot: () => lifecycleBot,
        pathfinderPlugin: plugin,
        Movements: class {
          constructor() {
            return movementConfig;
          }
        },
        goals: { GoalNear, GoalFollow }
      })
    );
    await waitFor(() => listeners.has("spawn"));
    listeners.get("spawn")?.[0]();
    const handle = await starting;

    expect(loadedPlugin).toBe(plugin);
    expect(configuredMovements).toBe(movementConfig);
    expect(handle.movement.connectivity()).toBe("connected");

    await handle.stop();

    expect(handle.movement.connectivity()).toBe("disconnected");
    expect(quitCalls).toBe(1);
  });

  it("lands onto a distant first waypoint before pathfinding", async () => {
    const goals: unknown[] = [];
    const landed: Waypoint[] = [];
    const pathfinder: PathfinderSurface = {
      goto: async (goal) => {
        goals.push(goal);
      },
      setGoal: () => undefined,
      stop: () => undefined
    };
    const bot: MineflayerBotSurface = {
      entity: { position: { x: 0, y: 64, z: 0 } },
      game: { dimension: "overworld" },
      players: {},
      pathfinder
    };
    const far: Waypoint = { id: "far", name: "Far", x: 500, y: 70, z: 0 };
    const movement = new MineflayerMovementAdapter({
      bot,
      goals: { GoalNear, GoalFollow },
      approachLand: async (waypoint) => {
        landed.push(waypoint);
      },
      approachThreshold: 64
    });

    await movement.navigateWaypoints([far], {
      signal: new AbortController().signal,
      approach: true
    });

    expect(landed).toEqual([far]);
    expect(goals).toEqual([new GoalNear(500, 70, 0, 2)]);
  });

  it("does not land when the bot is already near the waypoint", async () => {
    const landed: Waypoint[] = [];
    const pathfinder: PathfinderSurface = {
      goto: async () => undefined,
      setGoal: () => undefined,
      stop: () => undefined
    };
    const bot: MineflayerBotSurface = {
      entity: { position: { x: 500, y: 64, z: 0 } },
      game: { dimension: "overworld" },
      players: {},
      pathfinder
    };
    const movement = new MineflayerMovementAdapter({
      bot,
      goals: { GoalNear, GoalFollow },
      approachLand: async (waypoint) => {
        landed.push(waypoint);
      },
      approachThreshold: 64
    });

    await movement.navigateWaypoints([{ id: "near", name: "Near", x: 502, y: 70, z: 0 }], {
      signal: new AbortController().signal,
      approach: true
    });

    expect(landed).toEqual([]);
  });

  it("does not land for non-first waypoints even when distant", async () => {
    const landed: Waypoint[] = [];
    const pathfinder: PathfinderSurface = {
      goto: async () => undefined,
      setGoal: () => undefined,
      stop: () => undefined
    };
    const bot: MineflayerBotSurface = {
      entity: { position: { x: 0, y: 64, z: 0 } },
      game: { dimension: "overworld" },
      players: {},
      pathfinder
    };
    const movement = new MineflayerMovementAdapter({
      bot,
      goals: { GoalNear, GoalFollow },
      approachLand: async (waypoint) => {
        landed.push(waypoint);
      },
      approachThreshold: 64
    });

    await movement.navigateWaypoints([{ id: "far", name: "Far", x: 900, y: 70, z: 0 }], {
      signal: new AbortController().signal
    });

    expect(landed).toEqual([]);
  });
});
