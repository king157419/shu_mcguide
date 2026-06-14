import vec3 from "vec3";
import { MovementFailure, type GuideConnectivity } from "../../application/contracts";
import type { Waypoint } from "../../minecraft/waypoints";
import {
  MineflayerMovementAdapter,
  toMovementFailure,
  type MineflayerBotSurface,
  type MineflayerGoalConstructors
} from "./movement";

type Listener = (...args: any[]) => void;

export type MineflayerLifecycleBotSurface = MineflayerBotSurface & {
  username?: string;
  chat(message: string): void;
  loadPlugin(plugin: unknown): void;
  on(event: string, listener: Listener): void;
  once(event: string, listener: Listener): void;
  removeListener(event: string, listener: Listener): void;
  quit?(reason?: string): void;
  end?(): void;
  blockAt?(point: unknown): { boundingBox?: string } | null | undefined;
};

export type MineflayerModules = {
  createBot(options: Record<string, unknown>): MineflayerLifecycleBotSurface;
  pathfinderPlugin: unknown;
  Movements: new (bot: MineflayerLifecycleBotSurface) => unknown;
  goals: MineflayerGoalConstructors;
};

export type MineflayerMovementStartOptions = {
  bot: Record<string, unknown>;
  waypointRange?: number;
  followRange?: number;
  followPollMs?: number;
};

export type MineflayerMovementHandle = {
  bot: MineflayerLifecycleBotSurface;
  movement: MineflayerMovementAdapter;
  stop(): Promise<void>;
};

export type MineflayerModuleLoader = () => Promise<MineflayerModules>;

export async function startMineflayerMovement(
  options: MineflayerMovementStartOptions,
  loadModules: MineflayerModuleLoader = loadMineflayerModules
): Promise<MineflayerMovementHandle> {
  const modules = await loadModules();
  const bot = modules.createBot(options.bot);
  let connectivity: GuideConnectivity = "connecting";
  bot.loadPlugin(modules.pathfinderPlugin);

  try {
    await waitForSpawn(bot);
    const movements = new modules.Movements(bot);
    if (!bot.pathfinder.setMovements) {
      throw new MovementFailure("terminal", "Mineflayer pathfinder cannot configure movements");
    }
    bot.pathfinder.setMovements(movements);
    connectivity = "connected";
  } catch (error) {
    connectivity = "disconnected";
    throw toMovementFailure(error);
  }

  bot.once("end", () => {
    connectivity = "disconnected";
  });
  const movement = new MineflayerMovementAdapter({
    bot,
    goals: modules.goals,
    connectivity: () => connectivity,
    waypointRange: options.waypointRange,
    followRange: options.followRange,
    followPollMs: options.followPollMs,
    approachLand: (waypoint) => landOnSurface(bot, waypoint.x, waypoint.z, waypoint.y)
  });

  return {
    bot,
    movement,
    async stop() {
      if (connectivity === "disconnected") {
        return;
      }
      connectivity = "disconnected";
      await movement.stop();
      if (bot.quit) {
        bot.quit("Campus navigation shutdown");
      } else {
        bot.end?.();
      }
    }
  };
}

async function loadMineflayerModules(): Promise<MineflayerModules> {
  const mineflayerModule = await import("mineflayer");
  const pathfinderModule = await import("mineflayer-pathfinder");
  const mineflayer =
    (mineflayerModule as { default?: unknown }).default ?? mineflayerModule;
  const pathfinder =
    (pathfinderModule as { default?: unknown }).default ?? pathfinderModule;
  const mineflayerSurface = mineflayer as {
    createBot(options: Record<string, unknown>): unknown;
  };
  const pathfinderSurface = pathfinder as {
    pathfinder: unknown;
    Movements: unknown;
    goals: unknown;
  };

  return {
    createBot: (options) =>
      mineflayerSurface.createBot(options) as MineflayerLifecycleBotSurface,
    pathfinderPlugin: pathfinderSurface.pathfinder,
    Movements: pathfinderSurface.Movements as MineflayerModules["Movements"],
    goals: pathfinderSurface.goals as MineflayerGoalConstructors
  };
}

function waitForSpawn(bot: MineflayerLifecycleBotSurface): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      bot.removeListener("spawn", onSpawn);
      bot.removeListener("error", onError);
      bot.removeListener("end", onEnd);
    };
    const onSpawn = () => {
      cleanup();
      resolve();
    };
    const onError = (error: unknown) => {
      cleanup();
      reject(error);
    };
    const onEnd = () => {
      cleanup();
      reject(new MovementFailure("terminal", "Mineflayer disconnected before spawn"));
    };

    bot.once("spawn", onSpawn);
    bot.once("error", onError);
    bot.once("end", onEnd);
  });
}

const APPROACH_TOP = 200;

function approachDelay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 在 (x,z) 列从高空向下找真实地面站立面 y：要求该块实心且正下方也实心（排除屋顶/天桥）。 */
function surfaceTopY(bot: MineflayerLifecycleBotSurface, x: number, z: number): number | undefined {
  if (!bot.blockAt) {
    return undefined;
  }
  const fx = Math.floor(x);
  const fz = Math.floor(z);
  for (let y = APPROACH_TOP; y >= -63; y -= 1) {
    const block = bot.blockAt(vec3(fx, y, fz));
    if (!block || block.boundingBox !== "block") {
      continue;
    }
    const below = bot.blockAt(vec3(fx, y - 1, fz));
    if (below && below.boundingBox === "block") {
      return y + 1;
    }
  }
  return undefined;
}

/**
 * 把 Bot 稳稳落到 (x,z) 的真实地表：高空 tp → 轮询等区块加载 → 采地表 → 落地。
 * 采不到地表（区块仍未加载等）时回退到烘焙数据的 fallbackY。需要 Bot 有 OP 才能执行 /tp。
 */
async function landOnSurface(
  bot: MineflayerLifecycleBotSurface,
  x: number,
  z: number,
  fallbackY: number
): Promise<void> {
  bot.chat(`/tp @s ${x.toFixed(1)} ${APPROACH_TOP} ${z.toFixed(1)}`);
  const deadline = Date.now() + 8000;
  while (
    Date.now() < deadline &&
    bot.blockAt &&
    !bot.blockAt(vec3(Math.floor(x), APPROACH_TOP, Math.floor(z)))
  ) {
    await approachDelay(150);
  }
  const surface = surfaceTopY(bot, x, z) ?? fallbackY;
  bot.chat(`/tp @s ${x.toFixed(1)} ${surface.toFixed(1)} ${z.toFixed(1)}`);
  await approachDelay(800);
}
