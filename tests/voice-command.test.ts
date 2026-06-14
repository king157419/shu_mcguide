import { describe, expect, it } from "vitest";
import { GuideRuntime } from "../src/application/guide-runtime";
import { VoiceCommandService } from "../src/application/voice-command";
import type { CampusGraph } from "../src/index";
import type { CampusRepository } from "../src/ports/campus-repository";

const campus: CampusGraph = {
  buildings: [
    { id: "library", name: "Library", mc: { x: 0, y: 64, z: 0 } },
    { id: "canteen", name: "Canteen", mc: { x: 100, y: 64, z: 0 } }
  ],
  roads: [{ from: "library", to: "canteen", distance: 100, time: 2 }]
};

function createHarness(transcript: string) {
  let snapshots = 0;
  let spoken = "";
  const repository: CampusRepository = {
    snapshot() {
      snapshots += 1;
      return structuredClone(campus);
    }
  };
  const runtime = new GuideRuntime({ repository });
  const voice = new VoiceCommandService({
    repository,
    runtime,
    stt: { transcribe: async () => transcript },
    tts: {
      speak: async (text) => {
        spoken = text;
        return Buffer.from("speech");
      }
    }
  });
  return { voice, spoken: () => spoken, snapshots: () => snapshots };
}

describe("VoiceCommandService", () => {
  it("previews a route and speaks the result in control-only mode", async () => {
    const harness = createHarness("navigate library canteen");

    const result = await harness.voice.process(Buffer.from("audio"));

    expect(result.result.ok).toBe(true);
    expect(result.result.route?.total).toBe(100);
    expect(result.reply).toContain("Library -> Canteen");
    expect(harness.spoken()).toBe(result.reply);
    expect(Buffer.from(result.audio)).toEqual(Buffer.from("speech"));
    expect(harness.snapshots()).toBe(1);
  });

  it("reports movement unavailable for an explicit voice guide request", async () => {
    const harness = createHarness("guide library canteen");

    const result = await harness.voice.process(Buffer.from("audio"));

    expect(result.result).toMatchObject({ ok: false, errorCode: "movement_unavailable" });
    expect(result.reply).toContain("Movement is unavailable");
  });

  it("rejects speech that does not contain a guide command", async () => {
    const harness = createHarness("hello campus");

    await expect(harness.voice.process(Buffer.from("audio"))).rejects.toThrow("No guide command");
  });
});
