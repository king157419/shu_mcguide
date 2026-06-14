/**
 * 最小连接验证：连上局域网世界，报告出生坐标/维度/脚下方块/在线玩家，然后退出。
 * 用法：npx tsx scripts/mc-smoke.ts --host localhost --port 51767
 */
import mineflayer from "mineflayer";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) {
  args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);
}
const host = args.get("host") ?? "localhost";
const port = Number(args.get("port") ?? 25565);
const username = args.get("username") ?? "NaviBot";

console.log(`连接 ${host}:${port}，用户名 ${username}（offline，版本 1.21.4）...`);
const bot = mineflayer.createBot({ host, port, username, auth: "offline", version: "1.21.4" });

const timeout = setTimeout(() => {
  console.error("✗ 30 秒内未进入世界，放弃");
  bot.end();
  process.exit(1);
}, 30000);

bot.once("login", () => console.log("✓ 已登录（login）"));

bot.once("spawn", () => {
  clearTimeout(timeout);
  const p = bot.entity.position;
  const below = bot.blockAt(p.offset(0, -1, 0));
  console.log("✓ 已进入世界（spawn）");
  console.log(`  维度: ${bot.game.dimension}`);
  console.log(`  坐标: x=${p.x.toFixed(1)} y=${p.y.toFixed(1)} z=${p.z.toFixed(1)}`);
  console.log(`  脚下方块: ${below?.name ?? "?"}（地面 Y≈${Math.floor(p.y) - 1}）`);
  console.log(`  在线玩家: ${Object.keys(bot.players).join(", ")}`);
  setTimeout(() => {
    bot.quit();
    process.exit(0);
  }, 1500);
});

bot.on("kicked", (reason) => {
  console.error("✗ 被踢出:", typeof reason === "string" ? reason : JSON.stringify(reason));
  process.exit(1);
});
bot.on("error", (error) => {
  console.error("✗ 连接错误:", error instanceof Error ? error.message : String(error));
  process.exit(1);
});
bot.on("end", (reason) => console.log("连接结束:", reason));
