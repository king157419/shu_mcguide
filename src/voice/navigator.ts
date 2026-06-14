import { parseNavigationIntent, type NavigationIntent } from "../ai/intent";
import { findRoute, type CampusGraph } from "../index";
import type { SpeechToText, TextToSpeech } from "./voice";

export type VoiceNavigationInput = {
  audio: Buffer | Uint8Array | string;
  campus: CampusGraph;
  stt: SpeechToText;
  tts: TextToSpeech;
  llm?: (text: string, campus: CampusGraph) => Promise<NavigationIntent | undefined>;
};

export type VoiceNavigationResult = {
  transcript: string;
  reply: string;
  speech: Buffer | Uint8Array | string;
};

export async function processVoiceNavigationAudio(
  input: VoiceNavigationInput
): Promise<VoiceNavigationResult> {
  const transcript = await input.stt.transcribe(input.audio);
  const intent = parseNavigationIntent(transcript, input.campus) ?? (input.llm ? await input.llm(transcript, input.campus) : undefined);

  if (!intent) {
    throw new Error("无法识别导航意图");
  }

  const reply = renderSpokenRoute(input.campus, intent);
  const speech = await input.tts.speak(reply);

  return { transcript, reply, speech };
}

function renderSpokenRoute(campus: CampusGraph, intent: NavigationIntent): string {
  const route = findRoute(campus, intent.from, intent.to, intent.metric);
  const totalLabel = intent.metric === "distance" ? "总距离" : "总时间";
  const unit = intent.metric === "distance" ? "米" : "分钟";

  return [
    `路线：${route.path.map((building) => building.name).join(" -> ")}`,
    `${totalLabel}：${route.total} ${unit}`
  ].join("\n");
}
