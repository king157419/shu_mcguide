import { afterEach, describe, expect, it } from "vitest";
import { GuideRuntime } from "../src/application/guide-runtime";
import { StaticCampusRepository } from "../src/ports/campus-repository";
import type { CampusGraph } from "../src/index";
import {
  startControlServer,
  type ControlServerHandle
} from "../src/adapters/http/control-server";

const campus: CampusGraph = {
  buildings: [
    { id: "library", name: "Library", mc: { x: 0, y: 64, z: 0 } },
    { id: "corner", name: "Corner", mc: { x: 50, y: 64, z: 0 } },
    { id: "canteen", name: "Canteen", mc: { x: 100, y: 64, z: 50 } }
  ],
  roads: [
    { from: "library", to: "corner", distance: 50, time: 1 },
    { from: "corner", to: "canteen", distance: 70, time: 2 }
  ]
};

const handles: ControlServerHandle[] = [];

afterEach(async () => {
  await Promise.all(handles.splice(0).map((handle) => handle.close()));
});

async function start(
  options: Parameters<typeof startControlServer>[0] = createOptions()
): Promise<ControlServerHandle> {
  const handle = await startControlServer(options);
  handles.push(handle);
  return handle;
}

function createOptions() {
  const repository = new StaticCampusRepository(campus);
  return {
    repository,
    runtime: new GuideRuntime({
      repository,
      tours: [{ id: "highlights", name: "Highlights", stops: ["library", "canteen"], metric: "distance" }]
    }),
    port: 0
  };
}

async function json(response: Response): Promise<any> {
  return response.json();
}

describe("control server", () => {
  it("binds to loopback by default and serves a usable control center", async () => {
    const server = await start();

    expect(server.host).toBe("127.0.0.1");
    expect(server.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);

    const page = await fetch(server.url);
    const html = await page.text();
    expect(page.headers.get("content-type")).toContain("text/html");
    expect(html).toContain("Campus Control Center");
    expect(html).toContain("Preview Route");
    expect(html).toContain("Guide Me");
    expect(html).toContain("campus-map");
    expect(html).toContain("Start Tour");
    expect(html).toContain("Follow Player");
    expect(html).toContain("Stop Guide");

    const script = await (await fetch(`${server.url}/control-center.js`)).text();
    expect(script).toContain("MediaRecorder");
    expect(script).toContain("/api/events");
  });

  it("rejects non-loopback binding unless explicitly enabled", async () => {
    await expect(
      startControlServer({ ...createOptions(), host: "0.0.0.0" })
    ).rejects.toThrow("Non-loopback");
  });

  it("exposes status, campus, route preview, and command APIs", async () => {
    const server = await start();

    expect(await json(await fetch(`${server.url}/api/status`))).toMatchObject({
      mode: "idle",
      connectivity: "control-only"
    });
    expect(await json(await fetch(`${server.url}/api/campus`))).toEqual(campus);
    expect(await json(await fetch(`${server.url}/api/tours`))).toMatchObject([
      { id: "highlights", name: "Highlights" }
    ]);

    const preview = await fetch(`${server.url}/api/route-preview`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from: "library", to: "canteen", metric: "distance" })
    });
    expect(preview.status).toBe(200);
    expect(await json(preview)).toMatchObject({
      ok: true,
      route: {
        total: 120,
        metric: "distance"
      },
      state: { mode: "idle" }
    });

    const guide = await fetch(`${server.url}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        command: { type: "guide", from: "library", to: "canteen", metric: "distance" },
        requestedBy: "presenter"
      })
    });
    expect(guide.status).toBe(409);
    expect(await json(guide)).toMatchObject({
      error: { code: "movement_unavailable" },
      result: { state: { mode: "idle", connectivity: "control-only" } }
    });
  });

  it("returns structured validation and body-limit errors", async () => {
    const server = await start();

    const invalid = await fetch(`${server.url}/api/route-preview`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from: "library" })
    });
    expect(invalid.status).toBe(400);
    expect(await json(invalid)).toMatchObject({
      error: { code: "invalid_request" }
    });

    const oversizedJson = await fetch(`${server.url}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ padding: "x".repeat(64 * 1024) })
    });
    expect(oversizedJson.status).toBe(413);
    expect(await json(oversizedJson)).toEqual({
      error: {
        code: "payload_too_large",
        message: "JSON body exceeds 64 KiB"
      }
    });
  });

  it("replays ordered SSE events after Last-Event-ID", async () => {
    const options = createOptions();
    options.runtime.events.publish({ type: "one", message: "One" });
    options.runtime.events.publish({ type: "two", message: "Two" });
    options.runtime.events.publish({ type: "three", message: "Three" });
    const server = await start(options);
    const controller = new AbortController();

    const response = await fetch(`${server.url}/api/events`, {
      headers: { "last-event-id": "1" },
      signal: controller.signal
    });
    const reader = response.body!.getReader();
    const chunk = await reader.read();
    controller.abort();
    const text = new TextDecoder().decode(chunk.value);

    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(text).not.toContain("id: 1");
    expect(text.indexOf("id: 2")).toBeLessThan(text.indexOf("id: 3"));
    expect(text).toContain('"type":"two"');
    expect(text).toContain('"type":"three"');
  });

  it("runs injected voice dependencies and returns base64 audio", async () => {
    const options = createOptions();
    const server = await start({
      ...options,
      voice: {
        stt: {
          transcribe: async (audio) => {
            expect(Buffer.from(audio ?? [])).toEqual(Buffer.from("fake-webm"));
            return "navigate library canteen";
          }
        },
        tts: {
          speak: async (reply) => {
            expect(reply).toContain("Library");
            expect(reply).toContain("Canteen");
            return Buffer.from([1, 2, 3]);
          }
        }
      }
    });

    const response = await fetch(`${server.url}/api/voice`, {
      method: "POST",
      headers: { "content-type": "audio/webm" },
      body: Buffer.from("fake-webm")
    });
    expect(response.status).toBe(200);
    expect(await json(response)).toMatchObject({
      transcript: "navigate library canteen",
      audio: Buffer.from([1, 2, 3]).toString("base64"),
      result: { ok: true, route: { total: 120 } }
    });
  });

  it("enforces the 10 MiB voice limit and reports missing voice dependencies", async () => {
    const server = await start();

    const unavailable = await fetch(`${server.url}/api/voice`, {
      method: "POST",
      body: Buffer.from("audio")
    });
    expect(unavailable.status).toBe(503);
    expect(await json(unavailable)).toMatchObject({
      error: { code: "voice_unavailable" }
    });

    const oversized = await fetch(`${server.url}/api/voice`, {
      method: "POST",
      body: Buffer.alloc(10 * 1024 * 1024 + 1)
    });
    expect(oversized.status).toBe(413);
    expect(await json(oversized)).toEqual({
      error: {
        code: "payload_too_large",
        message: "Voice upload exceeds 10 MiB"
      }
    });
  });
});
