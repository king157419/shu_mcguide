/**
 * 导航演示：算 A* 路线 -> 安全落到起点地表 -> 用 pathfinder 沿真实路点行走，
 * 同时按真实地表高度用粒子把路线画成发光的线（循环重画）。
 *
 * 先跑 scripts/snap-to-ground.ts 把 data 的 y 烘焙成真实地表后，路点/粒子/行走都会贴地。
 *
 * 用法：npx tsx scripts/mc-nav-demo.ts --port 55625 --from 南区1号楼 --to 南区3号楼 [--seconds 1800] [--no-walk]
 */
import { createRequire } from "node:module";
import mineflayer from "mineflayer";
import vec3 from "vec3";
// mineflayer-pathfinder 是 CJS 包，ESM 具名导入取不到 goals，用 createRequire 同步取（保留类型）。
const require = createRequire(import.meta.url);
const { pathfinder, Movements, goals } = require("mineflayer-pathfinder") as typeof import("mineflayer-pathfinder");
import { loadCampusFile } from "../src/campus-data";
import { searchRoute } from "../src/index";
import { routeToWaypoints, type Waypoint } from "../src/minecraft/waypoints";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 1) {
  const token = process.argv[i];
  if (token.startsWith("--")) {
    const next = process.argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      args.set(token.slice(2), "true");
    } else {
      args.set(token.slice(2), next);
      i += 1;
    }
  }
}
const host = args.get("host") ?? "localhost";
const port = Number(args.get("port") ?? 25565);
const data = args.get("data") ?? "data/shu-campus.json";
const from = args.get("from") ?? "南区1号楼";
const to = args.get("to") ?? "南区3号楼";
const seconds = Number(args.get("seconds") ?? 1800);
const walk = args.get("no-walk") !== "true";
const TOP = 200; // 落地/采样用的高空起点

type P = { x: number; y: number; z: number };

const campus = loadCampusFile(data);
const { route, stats } = searchRoute(campus, from, to, "distance", { algorithm: "astar" });
const waypoints = routeToWaypoints(route);
const points = densify(waypoints, 3);
const start = points[0];
// 建筑中心点常落在 Arnis 3D 建筑内部/封闭低地，无法行走；Bot 只走「路网段」（去掉首尾建筑端点），
// 站到路口上沿真实路面走。建筑端点仍由粒子画出（相当于把人领到楼附近的路上）。
const walkPath: Waypoint[] = waypoints.length > 2 ? waypoints.slice(1, -1) : waypoints;

console.log(`路线 ${from} -> ${to}：${route.path.length} 节点 / ${route.total} 米 / ${waypoints.length} 路点 -> ${points.length} 粒子点（A* 探索 ${stats.expandedCount}）`);

const bot = mineflayer.createBot({ host, port, username: "GuideBot", auth: "offline", version: "1.21.4" });
bot.loadPlugin(pathfinder);
const queue: string[] = [];

bot.once("spawn", async () => {
  console.log("GuideBot 已上线 -> 安全落到起点地表 -> 采样高度 -> 画线" + (walk ? " + 沿路点行走" : ""));

  // 安全落地：落到「路网段」第一个路口（在路面上、可行走），而非建筑中心（常被墙体封闭）。
  const landAt = walk ? walkPath[0] : start;
  const surfaceAt = await landOnSurface(landAt.x, landAt.z);
  console.log(`Bot 落到起步路口 y=${bot.entity.position.y.toFixed(1)}（地表≈${surfaceAt}，坐标 ${landAt.x.toFixed(0)},${landAt.z.toFixed(0)}）`);

  const commands = points.map((p) => {
    const topY = surfaceTop(p.x, p.z) ?? p.y;
    return `/particle minecraft:happy_villager ${p.x.toFixed(1)} ${(topY + 0.2).toFixed(1)} ${p.z.toFixed(1)} 0 0 0 0 1 force`;
  });
  console.log(`已按真实地表生成 ${commands.length} 个粒子点；起点(飞过去看)：${start.x.toFixed(0)} ${surfaceAt} ${start.z.toFixed(0)}`);

  setInterval(() => {
    for (let n = 0; n < 5 && queue.length > 0; n += 1) {
      bot.chat(queue.shift() as string);
    }
  }, 200);
  const redraw = (): void => {
    if (queue.length < commands.length) {
      queue.push(...commands);
    }
  };
  redraw();
  setInterval(redraw, 1500);

  if (walk) {
    void walkRoute();
  }

  setTimeout(() => {
    console.log("演示结束，退出");
    bot.quit();
    process.exit(0);
  }, seconds * 1000);
});

bot.on("message", (message) => {
  const text = message.toString();
  if (/未知|[Uu]nknown|权限|permission|spam|刷屏/.test(text)) {
    console.log("[服务器]", text);
  }
});
bot.on("kicked", (reason) => {
  console.error("✗ 被踢:", typeof reason === "string" ? reason : JSON.stringify(reason));
  process.exit(1);
});
bot.on("error", (error) => console.error("✗ 错误:", error instanceof Error ? error.message : String(error)));

/** 沿真实路点逐段行走（每段距离短、区块随行加载，避免远距离寻路失败）。 */
async function walkRoute(): Promise<void> {
  const movements = new Movements(bot);
  movements.canDig = false; // 只走路，不破坏地图
  movements.allowParkour = true;
  bot.pathfinder.setMovements(movements);

  // 诊断：打印每次寻路结果（success/noPath/timeout/partial）。
  bot.on("path_update", (r: { status: string; path: unknown[]; visitedNodes: number; cost: number }) => {
    console.log(`  [path_update] status=${r.status} 路段=${r.path.length} 访问=${r.visitedNodes} 代价=${r.cost.toFixed(0)}`);
  });

  // 从 index 1 起走（index 0 是刚落脚的起步路口）。
  for (let i = 1; i < walkPath.length; i += 1) {
    const w = walkPath[i];
    const before = bot.entity.position.clone();
    try {
      await goTo(w);
      const p = bot.entity.position;
      console.log(`  ✓ 到达 ${i}/${walkPath.length - 1} ${w.name} -> ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}（目标 ${w.x},${w.y},${w.z}）`);
    } catch (error) {
      const p = bot.entity.position;
      const moved = Math.hypot(p.x - before.x, p.z - before.z);
      console.log(`  ⚠ ${i} ${w.name} 失败：${error instanceof Error ? error.message : String(error)}；移动 ${moved.toFixed(1)} 格，现位置 ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}，目标 ${w.x},${w.y},${w.z}`);
    }
  }
  console.log("✓ 路网段结束");
}

function goTo(w: Waypoint): Promise<void> {
  return new Promise((resolve, reject) => {
    const goal = new goals.GoalNear(w.x, w.y, w.z, 2);
    const onReached = (): void => {
      cleanup();
      resolve();
    };
    const onTimeout = (): void => {
      cleanup();
      bot.pathfinder.stop();
      reject(new Error("超时"));
    };
    const cleanup = (): void => {
      clearTimeout(timer);
      bot.removeListener("goal_reached", onReached);
    };
    const timer = setTimeout(onTimeout, 20000);
    bot.once("goal_reached", onReached);
    bot.pathfinder.setGoal(goal);
  });
}

/** 安全落地：tp 到高空 -> 等区块 -> 采地表 -> tp 落到地表+1。返回地表 y。 */
async function landOnSurface(x: number, z: number): Promise<number> {
  bot.chat(`/tp @s ${x.toFixed(1)} ${TOP} ${z.toFixed(1)}`);
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline && !bot.blockAt(vec3(Math.floor(x), TOP, Math.floor(z)))) {
    await delay(150);
  }
  const surface = surfaceTop(x, z) ?? 0;
  bot.chat(`/tp @s ${x.toFixed(1)} ${surface} ${z.toFixed(1)}`);
  await delay(800);
  return surface;
}

/**
 * 在 (x,z) 列从 y=TOP 向下找真实地面站立面 y：要求该块实心且其正下方也实心，
 * 排除建筑屋顶 / 天桥 / 悬挑（下方为空气）。需该区块已加载。
 */
function surfaceTop(x: number, z: number): number | undefined {
  const fx = Math.floor(x);
  const fz = Math.floor(z);
  for (let y = TOP; y >= -63; y -= 1) {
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

function densify(wps: Waypoint[], step: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < wps.length - 1; i += 1) {
    const a = wps[i];
    const b = wps[i + 1];
    const segments = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 0; k < segments; k += 1) {
      const t = k / segments;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  const last = wps[wps.length - 1];
  out.push({ x: last.x, y: last.y, z: last.z });
  return out;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
