import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCampusFile } from "../src/campus-data";
import {
  attachRuntimeChat,
  createRuntimeChatHandler,
  createNavigationReply,
  createNavigationReplyAsync,
  handleSurveyChatMessage,
  parseNavigationChat
} from "../src/minecraft/bot";
import { GuideRuntime } from "../src/application/guide-runtime";
import { StaticCampusRepository } from "../src/ports/campus-repository";

function tempCampusFile(): string {
  const file = join(mkdtempSync(join(tmpdir(), "bot-survey-")), "campus.json");
  writeFileSync(file, JSON.stringify({ buildings: [], roads: [] }), "utf8");
  return file;
}

describe("parseNavigationChat", () => {
  it("parses navigation chat commands", () => {
    expect(parseNavigationChat("导航 图书馆 东区食堂")).toEqual({
      from: "图书馆",
      to: "东区食堂",
      metric: "distance"
    });
  });

  it("supports fastest-route chat commands", () => {
    expect(parseNavigationChat("最快 宿舍 图书馆")).toEqual({
      from: "宿舍",
      to: "图书馆",
      metric: "time"
    });
  });

  it("ignores unrelated chat", () => {
    expect(parseNavigationChat("今天去哪玩")).toBeUndefined();
  });
});

describe("createNavigationReply", () => {
  it("creates a route reply with Minecraft waypoints", () => {
    const reply = createNavigationReply("导航 图书馆 东区食堂", "data/shu-baoshan.sample.json");

    expect(reply).toContain("路线：图书馆 -> J楼 -> 东区食堂");
    expect(reply).toContain("总距离：410 米");
    expect(reply).toContain("坐标：图书馆(0,64,0)");
  });

  it("accepts natural language route requests", () => {
    const reply = createNavigationReply("带我从宿舍到行政楼，走最快路线", "data/shu-baoshan.sample.json");

    expect(reply).toContain("路线：东区宿舍");
    expect(reply).toContain("行政楼");
    expect(reply).toContain("总时间：");
  });
});

describe("createNavigationReplyAsync", () => {
  it("uses an injected LLM parser when local parsing cannot infer two buildings", async () => {
    const reply = await createNavigationReplyAsync(
      "我要去吃饭，从图书馆出发，走快一点",
      "data/shu-baoshan.sample.json",
      async () => ({ from: "library", to: "east-canteen", metric: "time" })
    );

    expect(reply).toContain("路线：图书馆 -> J楼 -> 东区食堂");
    expect(reply).toContain("总时间：7 分钟");
  });

  it("does not call LLM fallback when local parsing succeeds", async () => {
    let called = false;
    const reply = await createNavigationReplyAsync(
      "导航 图书馆 东区食堂",
      "data/shu-baoshan.sample.json",
      async () => {
        called = true;
        return { from: "library", to: "admin", metric: "distance" };
      }
    );

    expect(reply).toContain("路线：图书馆 -> J楼 -> 东区食堂");
    expect(called).toBe(false);
  });
});

describe("handleSurveyChatMessage", () => {
  it("records a building at the player's current position", () => {
    const file = tempCampusFile();

    const result = handleSurveyChatMessage("mark-building library Library aliases=lib", file, {
      x: 1.2,
      y: 64.6,
      z: -3.4
    });

    const campus = loadCampusFile(file);
    expect(result.handled).toBe(true);
    expect(result.reply).toContain("Library");
    expect(campus.buildings[0]).toMatchObject({
      id: "library",
      name: "Library",
      aliases: ["lib"],
      mc: { x: 1, y: 65, z: -3 }
    });
  });

  it("records a road without requiring a player position", () => {
    const file = tempCampusFile();
    handleSurveyChatMessage("mark-building library Library", file, { x: 0, y: 64, z: 0 });
    handleSurveyChatMessage("mark-building canteen Canteen", file, { x: 100, y: 64, z: 0 });

    const result = handleSurveyChatMessage("mark-road library canteen 100 2", file);

    expect(result.handled).toBe(true);
    expect(loadCampusFile(file).roads).toEqual([
      { from: "library", to: "canteen", distance: 100, time: 2 }
    ]);
  });

  it("leaves unrelated chat unhandled", () => {
    const file = tempCampusFile();

    expect(handleSurveyChatMessage("hello there", file)).toEqual({ handled: false });
  });
});

describe("createRuntimeChatHandler", () => {
  it("submits shared guide commands and formats the runtime result", async () => {
    const campus = loadCampusFile("data/shu-baoshan.sample.json");
    const runtime = new GuideRuntime({ repository: new StaticCampusRepository(campus) });
    const handler = createRuntimeChatHandler(runtime, () => campus);

    const reply = await handler("presenter", "nav library east-canteen");

    expect(reply).toContain("图书馆 -> J楼 -> 东区食堂");
    expect(reply).toContain("410");
  });

  it("formats status and leaves unrelated chat unhandled", async () => {
    const campus = loadCampusFile("data/shu-baoshan.sample.json");
    const runtime = new GuideRuntime({ repository: new StaticCampusRepository(campus) });
    const handler = createRuntimeChatHandler(runtime, () => campus);

    expect(await handler("presenter", "status")).toContain("idle");
    expect(await handler("presenter", "hello there")).toBeUndefined();
  });
});

describe("attachRuntimeChat", () => {
  it("attaches shared runtime commands to a Mineflayer-like chat surface", async () => {
    const campus = loadCampusFile("data/shu-baoshan.sample.json");
    const runtime = new GuideRuntime({ repository: new StaticCampusRepository(campus) });
    const messages: string[] = [];
    let listener: ((username: string, message: string) => Promise<void>) | undefined;
    const detach = attachRuntimeChat(
      {
        username: "CampusGuideBot",
        chat: (message) => messages.push(message),
        on: (_event, nextListener) => {
          listener = nextListener;
        },
        removeListener: () => {
          listener = undefined;
        }
      },
      runtime,
      () => campus
    );

    expect(messages[0]).toContain("Campus guide online");
    await listener?.("presenter", "nav library east-canteen");
    expect(messages.join("\n")).toContain("410");

    const countBeforeOwnMessage = messages.length;
    await listener?.("CampusGuideBot", "status");
    expect(messages).toHaveLength(countBeforeOwnMessage);

    detach();
    expect(listener).toBeUndefined();
  });
});
