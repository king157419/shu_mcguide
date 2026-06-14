export type VoiceConfig = {
  sttModel: string;
  ttsModel: string;
  ttsVoice: string;
};

export interface SpeechToText {
  transcribe(input?: Buffer | Uint8Array | string): Promise<string>;
}

export interface TextToSpeech {
  speak(text: string): Promise<Buffer | Uint8Array | string>;
}

export function getVoiceConfig(env: NodeJS.ProcessEnv = process.env): VoiceConfig {
  return {
    sttModel: env.STT_MODEL ?? "whisper-1",
    ttsModel: env.TTS_MODEL ?? "gpt-4o-mini-tts",
    ttsVoice: env.TTS_VOICE ?? "alloy"
  };
}

export class NullSpeechToText implements SpeechToText {
  async transcribe(): Promise<string> {
    throw new Error("STT 尚未配置：请在 .env 中提供语音识别服务");
  }
}

export class NullTextToSpeech implements TextToSpeech {
  async speak(_text: string): Promise<Buffer> {
    throw new Error("TTS 尚未配置：请在 .env 中提供语音合成服务");
  }
}
