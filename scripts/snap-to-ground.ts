/**
 * 贴地烘焙（PRD F5）：连入已开局域网的 Arnis 世界，把 data/shu-campus.json 里所有
 * 节点 / 道路折点那个常数 y=-61 替换成「该 (x,z) 列的真实地表高度」。烘焙一次，之后
 * 路点 / 粒子 / 带路 / pathfinder 全部自动贴地，不再悬空或埋进土里。
 *
 * 采样原理：forceload 只在服务端保活区块，并不会把远处区块推给客户端；真正能让 Bot 收到
 * 区块的是「把 Bot tp 过去」。所以这里用 spectator + tp 逐列加载、从高空向下找第一块实心
 * 地表方块。命名建筑（id 以 b 开头）容易采到楼顶，故改用它接入的最近路口的地表 Y。
 *
 * 用法：
 *   npx tsx scripts/snap-to-ground.ts --port 55625            # 就地写回 data/shu-campus.json（先备份 .bak）
 *   npx tsx scripts/snap-to-ground.ts --port 55625 --dry      # 只采样不写文件
 *   npx tsx scripts/snap-to-ground.ts --port 55625 --top 180 --wait 5000
 *
 * 需求：世界已开局域网且允许命令（Bot 能用 /tp 与 /gamemode）。版本 1.21.4，offline。
 */
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import mineflayer from "mineflayer";
import vec3 from "vec3";

type Coord = { x: number; y: number; z: number };
type Bld = { id: string; name: string; mc: Coord; aliases?: string[] };
type Road = { from: string; to: string; distance: number; time?: number; bidirectional?: boolean; path?: Coord[] };
type Graph = { note?: string; buildings: Bld[]; roads: Road[] };

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 1) {
  const token = process.argv[i];
  if (token.startsWith("--")) {
    const key = token.slice(2);
    const next = process.argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      args.set(key, "true"); // 布尔开关
    } else {
      args.set(key, next);
      i += 1;
    }
  }
}
const host = args.get("host") ?? "localhost";
const port = Number(args.get("port") ?? 25565);
const dataPath = args.get("data") ?? "data/shu-campus.json";
const top = Number(args.get("top") ?? 200); // 从这个高度向下找地表
const waitMs = Number(args.get("wait") ?? 4000); // 单列等待区块加载上限
const dry = args.get("dry") === "true";
const limit = args.has("limit") ? Number(args.get("limit")) : Infinity; // 仅采前 N 列（调试用，强制 dry）

// 不算「地表」的方块：树叶/树干/竹子/积雪等地表上方覆盖物（命中会让标记浮在树冠上）。
const NON_GROUND = /leaves|_log$|_wood$|^vine|mushroom_block|bamboo|^snow$|scaffolding/;

const graph = JSON.parse(readFileSync(dataPath, "utf8")) as Graph;

// 收集需要采样的唯一列（key=`fx,fz`）。
const columns = new Map<string, { fx: number; fz: number }>();
const colKey = (x: number, z: number): string => `${Math.floor(x)},${Math.floor(z)}`;
const addColumn = (x: number, z: number): void => {
  const fx = Math.floor(x);
  const fz = Math.floor(z);
  columns.set(`${fx},${fz}`, { fx, fz });
};
for (const b of graph.buildings) {
  addColumn(b.mc.x, b.mc.z);
}
for (const r of graph.roads) {
  for (const p of r.path ?? []) {
    addColumn(p.x, p.z);
  }
}

// 命名建筑(b*) -> 它接入的最近路口(n*) id：用最短的一条 access 边推断。
const accessJunction = new Map<string, string>();
const accessDist = new Map<string, number>();
const isJunction = (id: string): boolean => /^n/.test(id);
const isBuilding = (id: string): boolean => /^b/.test(id);
const considerAccess = (buildingId: string, junctionId: string, dist: number): void => {
  if (!isBuilding(buildingId) || !isJunction(junctionId)) {
    return;
  }
  if (!accessDist.has(buildingId) || dist < (accessDist.get(buildingId) as number)) {
    accessDist.set(buildingId, dist);
    accessJunction.set(buildingId, junctionId);
  }
};
for (const r of graph.roads) {
  considerAccess(r.from, r.to, r.distance);
  considerAccess(r.to, r.from, r.distance);
}

// 蛇形排序（按区块 z 行、x 列交替方向），让相邻列尽量共享已加载区块，减少 tp 次数。
const sortedColumns = [...columns.values()].sort((a, b) => {
  const cza = a.fz >> 4;
  const czb = b.fz >> 4;
  if (cza !== czb) {
    return cza - czb;
  }
  const cxa = a.fx >> 4;
  const cxb = b.fx >> 4;
  return cza % 2 === 0 ? cxa - cxb : cxb - cxa;
});

console.log(
  `贴地烘焙：${graph.buildings.length} 节点 + ${graph.roads.reduce((n, r) => n + (r.path?.length ?? 0), 0)} 折点` +
    ` -> ${sortedColumns.length} 个唯一列；连接 ${host}:${port}（spectator+tp 采样，从 y=${top} 向下）`
);

const bot = mineflayer.createBot({ host, port, username: "GroundSurveyor", auth: "offline", version: "1.21.4" });
const groundY = new Map<string, number>(); // colKey -> 站立面 y
let failures = 0;

bot.once("spawn", async () => {
  bot.chat("/gamemode spectator");
  await delay(1500);

  let done = 0;
  let min = Infinity;
  let max = -Infinity;
  const targets = Number.isFinite(limit) ? sortedColumns.slice(0, limit) : sortedColumns;
  for (const { fx, fz } of targets) {
    const loaded = await ensureLoaded(fx, fz);
    const y = loaded ? surfaceTop(fx, fz) : undefined;
    if (y === undefined) {
      failures += 1;
    } else {
      groundY.set(`${fx},${fz}`, y);
      min = Math.min(min, y);
      max = Math.max(max, y);
    }
    done += 1;
    if (done % 50 === 0 || done === targets.length) {
      console.log(`  进度 ${done}/${targets.length}，已采样 ${groundY.size}，失败 ${failures}，y∈[${min},${max}]`);
    }
  }

  applyAndWrite(min, max);
  bot.quit();
  process.exit(failures > targets.length / 2 ? 1 : 0);
});

bot.on("kicked", (reason) => {
  console.error("✗ 被踢:", typeof reason === "string" ? reason : JSON.stringify(reason));
  process.exit(1);
});
bot.on("error", (error) => console.error("✗ 错误:", error instanceof Error ? error.message : String(error)));

function applyAndWrite(min: number, max: number): void {
  // 路口 / 折点：用自身列；命名建筑：优先用接入路口的地表 Y，回退自身列。
  let snappedJunctions = 0;
  let snappedBuildings = 0;
  let keptFlat = 0;
  const resolveOwn = (x: number, z: number): number | undefined => groundY.get(colKey(x, z));

  for (const b of graph.buildings) {
    let y: number | undefined;
    if (isBuilding(b.id)) {
      const j = accessJunction.get(b.id);
      const junction = j ? graph.buildings.find((x) => x.id === j) : undefined;
      y = junction ? resolveOwn(junction.mc.x, junction.mc.z) : undefined;
      y = y ?? resolveOwn(b.mc.x, b.mc.z); // 回退自身列
      if (y !== undefined) snappedBuildings += 1;
    } else {
      y = resolveOwn(b.mc.x, b.mc.z);
      if (y !== undefined) snappedJunctions += 1;
    }
    if (y === undefined) {
      keptFlat += 1;
    } else {
      b.mc.y = y;
    }
  }

  for (const r of graph.roads) {
    for (const p of r.path ?? []) {
      const y = resolveOwn(p.x, p.z);
      if (y === undefined) {
        keptFlat += 1;
      } else {
        p.y = y;
      }
    }
  }

  console.log(
    `\n采样完成：路口 ${snappedJunctions}、建筑 ${snappedBuildings}，地表 y∈[${min},${max}]；` +
      `未采到保持原值 ${keptFlat} 处，区块加载失败 ${failures} 列。`
  );

  if (dry || Number.isFinite(limit)) {
    console.log(Number.isFinite(limit) ? "--limit：调试采样，未写文件。" : "--dry：未写文件。");
    return;
  }
  copyFileSync(dataPath, `${dataPath}.bak`);
  writeFileSync(dataPath, `${JSON.stringify(graph, null, 2)}\n`, "utf8");
  console.log(`已写回 ${dataPath}（原文件备份为 ${dataPath}.bak）。重新验证：npm test && npm run typecheck`);
}

/** 确保 (fx,fz) 所在区块已加载到客户端；未加载则 tp 过去轮询等待。 */
async function ensureLoaded(fx: number, fz: number): Promise<boolean> {
  if (bot.blockAt(vec3(fx, top, fz))) {
    return true; // 区块已在，返回空气方块对象（非 null）
  }
  bot.chat(`/tp @s ${fx + 0.5} ${top} ${fz + 0.5}`);
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    await delay(120);
    if (bot.blockAt(vec3(fx, top, fz))) {
      return true;
    }
  }
  return false;
}

/**
 * 从 y=top 向下找「真实地面」站立面 y。要求该块实心、非地表覆盖物，且其正下方也实心——
 * 借此排除建筑屋顶 / 天桥 / 悬挑（它们下方是空气），避免把标记钉在楼顶。
 */
function surfaceTop(fx: number, fz: number): number | undefined {
  for (let y = top; y >= -63; y -= 1) {
    const block = bot.blockAt(vec3(fx, y, fz));
    if (!block || block.boundingBox !== "block" || NON_GROUND.test(block.name)) {
      continue;
    }
    const below = bot.blockAt(vec3(fx, y - 1, fz));
    if (below && below.boundingBox === "block") {
      return y + 1;
    }
  }
  return undefined;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
