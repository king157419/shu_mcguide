import { describe, expect, it } from "vitest";
import { loadCampusFile } from "../src/campus-data";
import { processVoiceNavigationAudio } from "../src/voice/navigator";
import type { SpeechToText, TextToSpeech } from "../src/voice/voice";

const campus = loadCampusFile("data/shu-baoshan.sample.json");

function fakeStt(transcript: string): SpeechToText {
  return {
    transcribe: async () => transcript
  };
}

function capturingTts(capture: { text?: string }): TextToSpeech {
  return {
    speak: async (text: string) => {
      capture.text = text;
      return Buffer.from("fake-audio");
    }
  };
}

describe("processVoiceNavigationAudio", () => {
  it("turns transcribed speech into a route reply and synthesized audio", async () => {
    const capture: { text?: string } = {};

    const result = await processVoiceNavigationAudio({
      audio: Buffer.from("fake-input"),
      campus,
      stt: fakeStt("带我从宿舍到行政楼，走最快路线"),
      tts: capturingTts(capture)
    });

    expect(result.transcript).toBe("带我从宿舍到行政楼，走最快路线");
    expect(result.reply).toContain("路线：东区宿舍");
    expect(result.reply).toContain("行政楼");
    expect(result.reply).toContain("总时间：");
    expect(Buffer.from(result.speech)).toEqual(Buffer.from("fake-audio"));
    expect(capture.text).toBe(result.reply);
  });

  it("uses LLM fallback when deterministic parsing cannot resolve the route", async () => {
    const result = await processVoiceNavigationAudio({
      audio: Buffer.from("fake-input"),
      campus,
      stt: fakeStt("我要去吃饭，从图书馆出发"),
      tts: capturingTts({}),
      llm: async () => ({ from: "library", to: "east-canteen", metric: "distance" })
    });

    expect(result.reply).toContain("路线：图书馆 -> J楼 -> 东区食堂");
  });

  it("throws a useful error when speech does not contain a navigation request", async () => {
    await expect(
      processVoiceNavigationAudio({
        audio: Buffer.from("fake-input"),
        campus,
        stt: fakeStt("今天天气不错"),
        tts: capturingTts({})
      })
    ).rejects.toThrow("无法识别导航意图");
  });
});
