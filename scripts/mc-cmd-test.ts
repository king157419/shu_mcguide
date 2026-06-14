/**
 * 命令权限探针：连上后让 Bot 试运行 /gamemode 与 /particle，收集服务器回执，判断
 * 局域网"允许命令"是否已开（开了的话 Bot 无需 op 即可发命令）。
 * 用法：npx tsx scripts/mc-cmd-test.ts --port 55625
 */
import mineflayer from "mineflayer";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) {
  args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);
}
const host = args.get("host") ?? "localhost";
const port = Number(args.get("port") ?? 25565);

const bot = mineflayer.createBot({ host, port, username: "NaviProbe", auth: "offline", version: "1.21.4" });
const messages: string[] = [];
bot.on("message", (message) => messages.push(message.toString()));

bot.once("spawn", () => {
  console.log(`已连接，初始游戏模式: ${bot.game.gameMode}`);
  bot.chat("/gamemode creative");
  bot.chat("/particle minecraft:flame ~ ~1 ~ 0.2 0.2 0.2 0 40 force");
  setTimeout(() => {
    console.log(`1.5 秒后游戏模式: ${bot.game.gameMode}`);
    console.log("=== 服务器回执 ===");
    for (const line of messages) {
      console.log("  ", line);
    }
    const ok = bot.game.gameMode === "creative";
    console.log(ok ? "✅ 命令已开启：Bot 能发命令，可直接做粒子演示（无需 op）" : "❌ 命令未生效：需重开局域网并把「允许命令」设为开");
    bot.quit();
    process.exit(0);
  }, 1500);
});

bot.on("kicked", (reason) => {
  console.error("✗ 被踢出:", typeof reason === "string" ? reason : JSON.stringify(reason));
  process.exit(1);
});
bot.on("error", (error) => {
  console.error("✗ 错误:", error instanceof Error ? error.message : String(error));
  process.exit(1);
});
