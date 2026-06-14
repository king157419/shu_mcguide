import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { createOpenAIChatClient, parseNavigationIntentWithOpenAI } from "../ai/llm";
import { loadCampusFile } from "../campus-data";
import { createOpenAIAudioClient, OpenAISpeechToText, OpenAITextToSpeech, type OpenAIAudioClient } from "./openai-voice";
import { processVoiceNavigationAudio } from "./navigator";
import { getVoiceConfig } from "./voice";

export type VoiceCliArgs = {
  audioFile: string;
  outputFile: string;
  dataFile: string;
};

const DEFAULT_DATA_FILE = "data/shu-baoshan.sample.json";
const DEFAULT_OUTPUT_FILE = "voice-reply.mp3";

export function parseVoiceCliArgs(argv: string[]): VoiceCliArgs {
  const values = new Map<string, string>();

  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    const value = argv[index + 1];
    if (!key?.startsWith("--") || value === undefined || value.startsWith("--")) {
      throw new Error("参数格式错误：请使用 --audio 录音文件 [--out 输出音频] [--data 地图文件]");
    }
    values.set(key.slice(2), value);
  }

  const audioFile = values.get("audio");
  if (!audioFile) {
    throw new Error("请提供 --audio 录音文件");
  }

  return {
    audioFile,
    outputFile: values.get("out") ?? DEFAULT_OUTPUT_FILE,
    dataFile: values.get("data") ?? DEFAULT_DATA_FILE
  };
}

export function requireOpenAIAudioClient(env: NodeJS.ProcessEnv = process.env): OpenAIAudioClient {
  const client = createOpenAIAudioClient(env);
  if (!client) {
    throw new Error("请在 .env 中提供 OPENAI_API_KEY");
  }
  return client;
}

export async function runVoiceCli(argv = process.argv.slice(2)): Promise<void> {
  const args = parseVoiceCliArgs(argv);
  const campus = loadCampusFile(args.dataFile);
  const audioClient = requireOpenAIAudioClient();
  const chatClient = createOpenAIChatClient();
  const voiceConfig = getVoiceConfig();
  const stt = new OpenAISpeechToText(audioClient, voiceConfig);
  const tts = new OpenAITextToSpeech(audioClient, voiceConfig);
  const llm = chatClient
    ? (text: string) => parseNavigationIntentWithOpenAI(text, campus, chatClient)
    : undefined;

  const result = await processVoiceNavigationAudio({
    audio: readFileSync(args.audioFile),
    campus,
    stt,
    tts,
    llm
  });

  writeFileSync(args.outputFile, Buffer.from(result.speech));
  console.log(`识别文本：${result.transcript}`);
  console.log(result.reply);
  console.log(`语音已写入：${args.outputFile}`);
}

if (process.argv[1]?.endsWith("voice-cli.ts") || process.argv[1]?.endsWith("voice-cli.js")) {
  runVoiceCli().catch((error) => {
    const text = error instanceof Error ? error.message : String(error);
    console.error(`语音导航失败：${text}`);
    process.exitCode = 1;
  });
}
