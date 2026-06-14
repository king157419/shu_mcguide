import { describe, expect, it } from "vitest";
import { getVoiceConfig, NullSpeechToText, NullTextToSpeech } from "../src/voice/voice";
import { OpenAISpeechToText, OpenAITextToSpeech, type OpenAIAudioClient } from "../src/voice/openai-voice";

describe("voice adapter defaults", () => {
  it("reads voice defaults without exposing secrets", () => {
    const config = getVoiceConfig({});

    expect(config).toEqual({
      sttModel: "whisper-1",
      ttsModel: "gpt-4o-mini-tts",
      ttsVoice: "alloy"
    });
  });

  it("allows environment overrides", () => {
    const config = getVoiceConfig({
      STT_MODEL: "custom-stt",
      TTS_MODEL: "custom-tts",
      TTS_VOICE: "verse"
    });

    expect(config.sttModel).toBe("custom-stt");
    expect(config.ttsModel).toBe("custom-tts");
    expect(config.ttsVoice).toBe("verse");
  });
});

describe("null voice adapters", () => {
  it("fail with actionable configuration messages", async () => {
    await expect(new NullSpeechToText().transcribe()).rejects.toThrow(
      "STT 尚未配置：请在 .env 中提供语音识别服务"
    );
    await expect(new NullTextToSpeech().speak("测试")).rejects.toThrow(
      "TTS 尚未配置：请在 .env 中提供语音合成服务"
    );
  });
});

describe("OpenAI-compatible voice adapters", () => {
  it("transcribes audio through an injected client", async () => {
    const client: OpenAIAudioClient = {
      audio: {
        transcriptions: {
          create: async () => ({ text: "从图书馆去食堂" })
        },
        speech: {
          create: async () => new Response()
        }
      }
    };

    const stt = new OpenAISpeechToText(client, { sttModel: "whisper-1" });

    await expect(stt.transcribe(Buffer.from("fake-audio"))).resolves.toBe("从图书馆去食堂");
  });

  it("synthesizes speech through an injected client", async () => {
    const audioBytes = new Uint8Array([1, 2, 3]);
    const client: OpenAIAudioClient = {
      audio: {
        transcriptions: {
          create: async () => ({ text: "" })
        },
        speech: {
          create: async () =>
            new Response(audioBytes, {
              headers: { "content-type": "audio/mpeg" }
            })
        }
      }
    };

    const tts = new OpenAITextToSpeech(client, { ttsModel: "tts-model", ttsVoice: "alloy" });
    const result = await tts.speak("路线开始");

    expect(Buffer.from(result)).toEqual(Buffer.from(audioBytes));
  });
});
