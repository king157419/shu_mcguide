import { describe, expect, it } from "vitest";
import { startCrazyRuntime } from "../src/composition/crazy";
import type { MovementPort } from "../src/ports/movement";

describe("startCrazyRuntime", () => {
  it("starts and closes a control-only runtime", async () => {
    const runtime = await startCrazyRuntime({
      dataFile: "data/shu-baoshan.sample.json",
      toursFile: "data/tours.sample.json",
      port: 0,
      controlOnly: true
    });

    expect(runtime.control.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(runtime.guide.status()).toMatchObject({ mode: "idle", connectivity: "control-only" });
    expect((await fetch(`${runtime.control.url}/api/status`)).status).toBe(200);

    await runtime.close();
    await expect(fetch(`${runtime.control.url}/api/status`)).rejects.toThrow();
  });

  it("wires an injected movement port into the shared guide runtime", async () => {
    const movement: MovementPort = {
      connectivity: () => "connected",
      currentPosition: async () => ({ x: 0, y: 64, z: 0, dimension: "overworld" }),
      playerPosition: async () => undefined,
      navigateWaypoints: async () => undefined,
      followPlayer: async () => undefined,
      stop: async () => undefined
    };
    const runtime = await startCrazyRuntime({
      dataFile: "data/shu-baoshan.sample.json",
      toursFile: "data/tours.sample.json",
      port: 0,
      movement
    });

    expect(runtime.guide.status().connectivity).toBe("connected");
    const response = await fetch(`${runtime.control.url}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        command: { type: "guide", from: "library", to: "j-building", metric: "distance" }
      })
    });
    expect(response.status).toBe(200);

    await runtime.close();
  });

  it("attaches Minecraft chat to the same guide runtime", async () => {
    const messages: string[] = [];
    let chatListener: ((username: string, message: string) => Promise<void>) | undefined;
    let stopped = false;
    const movement: MovementPort = {
      connectivity: () => "connected",
      currentPosition: async () => ({ x: 0, y: 64, z: 0, dimension: "overworld" }),
      playerPosition: async () => undefined,
      navigateWaypoints: async () => undefined,
      followPlayer: async () => undefined,
      stop: async () => undefined
    };
    const runtime = await startCrazyRuntime({
      dataFile: "data/shu-baoshan.sample.json",
      toursFile: "data/tours.sample.json",
      port: 0,
      controlOnly: false,
      minecraftHandle: {
        movement: movement as never,
        bot: {
          username: "CampusGuideBot",
          chat: (message: string) => messages.push(message),
          on: (_event: string, listener: (username: string, message: string) => Promise<void>) => {
            chatListener = listener;
          },
          once: () => undefined,
          removeListener: (event: string) => {
            if (event === "chat") chatListener = undefined;
          },
          loadPlugin: () => undefined,
          pathfinder: {
            goto: async () => undefined,
            setGoal: () => undefined,
            stop: () => undefined
          }
        } as never,
        stop: async () => {
          stopped = true;
        }
      }
    });

    await chatListener?.("presenter", "nav library east-canteen");
    expect(messages.join("\n")).toContain("410");

    await runtime.close();
    expect(chatListener).toBeUndefined();
    expect(stopped).toBe(true);
  });
});
