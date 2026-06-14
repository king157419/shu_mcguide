import { describe, expect, it } from "vitest";
import { parseVoiceCliArgs, requireOpenAIAudioClient } from "../src/voice/voice-cli";

describe("parseVoiceCliArgs", () => {
  it("parses required audio input and optional output path", () => {
    expect(parseVoiceCliArgs(["--audio", "request.webm", "--out", "reply.mp3"])).toEqual({
      audioFile: "request.webm",
      outputFile: "reply.mp3",
      dataFile: "data/shu-baoshan.sample.json"
    });
  });

  it("allows overriding the campus data file", () => {
    expect(parseVoiceCliArgs(["--audio", "request.webm", "--data", "data/real-map.json"])).toEqual({
      audioFile: "request.webm",
      outputFile: "voice-reply.mp3",
      dataFile: "data/real-map.json"
    });
  });

  it("requires an audio file", () => {
    expect(() => parseVoiceCliArgs(["--out", "reply.mp3"])).toThrow("请提供 --audio 录音文件");
  });
});

describe("requireOpenAIAudioClient", () => {
  it("fails clearly when OPENAI_API_KEY is missing", () => {
    expect(() => requireOpenAIAudioClient({})).toThrow("请在 .env 中提供 OPENAI_API_KEY");
  });
});
