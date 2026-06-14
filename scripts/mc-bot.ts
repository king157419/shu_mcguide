/**
 * 常驻连接：连上局域网世界后保持在线，持续打印聊天与状态，便于宿主在 Bot 在线时
 * 输入 `/op NaviBot` 授权（之后该世界永久记住）。Ctrl+C 退出。
 * 用法：npx tsx scripts/mc-bot.ts --host localhost --port 51767
 */
import mineflayer from "mineflayer";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) {
  args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);
}
const host = args.get("host") ?? "localhost";
const port = Number(args.get("port") ?? 25565);
const username = args.get("username") ?? "NaviBot";

console.log(`连接 ${host}:${port}，用户名 ${username}（offline，1.21.4），保持在线...`);
const bot = mineflayer.createBot({ host, port, username, auth: "offline", version: "1.21.4" });

bot.once("spawn", () => {
  const p = bot.entity.position;
  console.log("✓ 已在线（spawn）");
  console.log(`  坐标: x=${p.x.toFixed(1)} y=${p.y.toFixed(1)} z=${p.z.toFixed(1)}`);
  console.log("👉 现在请在游戏聊天框输入：/op NaviBot");
});

// 打印所有系统/聊天消息，方便确认 op 是否成功。
bot.on("message", (message) => console.log("[聊天]", message.toString()));

bot.on("kicked", (reason) => console.error("✗ 被踢出:", typeof reason === "string" ? reason : JSON.stringify(reason)));
bot.on("error", (error) => console.error("✗ 错误:", error instanceof Error ? error.message : String(error)));
bot.on("end", (reason) => {
  console.log("连接结束:", reason);
  process.exit(0);
});

setInterval(() => {
  if (bot.entity) {
    const p = bot.entity.position;
    console.log(`[心跳] 在线 x=${p.x.toFixed(0)} y=${p.y.toFixed(0)} z=${p.z.toFixed(0)}`);
  }
}, 15000);
