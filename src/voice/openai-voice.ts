import OpenAI from "openai";
import type { SpeechToText, TextToSpeech } from "./voice";

export type OpenAIAudioClient = {
  audio: {
    transcriptions: {
      create(options: { file: File; model: string }): Promise<{ text: string }>;
    };
    speech: {
      create(options: { model: string; voice: string; input: string }): Promise<Response>;
    };
  };
};

export type OpenAISttOptions = {
  sttModel: string;
};

export type OpenAITtsOptions = {
  ttsModel: string;
  ttsVoice: string;
};

export class OpenAISpeechToText implements SpeechToText {
  constructor(
    private readonly client: OpenAIAudioClient,
    private readonly options: OpenAISttOptions
  ) {}

  async transcribe(input: Buffer | Uint8Array | string = Buffer.alloc(0)): Promise<string> {
    const bytes = typeof input === "string" ? Buffer.from(input) : Buffer.from(input);
    const file = new File([bytes], "speech.webm", { type: "audio/webm" });
    const result = await this.client.audio.transcriptions.create({
      file,
      model: this.options.sttModel
    });

    return result.text;
  }
}

export class OpenAITextToSpeech implements TextToSpeech {
  constructor(
    private readonly client: OpenAIAudioClient,
    private readonly options: OpenAITtsOptions
  ) {}

  async speak(text: string): Promise<Buffer> {
    const response = await this.client.audio.speech.create({
      model: this.options.ttsModel,
      voice: this.options.ttsVoice,
      input: text
    });
    return Buffer.from(await response.arrayBuffer());
  }
}

export function createOpenAIAudioClient(env: NodeJS.ProcessEnv = process.env): OpenAIAudioClient | undefined {
  if (!env.OPENAI_API_KEY) {
    return undefined;
  }

  return new OpenAI({
    apiKey: env.OPENAI_API_KEY,
    baseURL: env.OPENAI_BASE_URL || undefined
  }) as unknown as OpenAIAudioClient;
}
