import type { CampusGraph } from "../index";
import type { CampusRepository } from "../ports/campus-repository";
import type { SpeechToText, TextToSpeech } from "../voice/voice";
import { parseGuideCommand } from "./command-parser";
import { createCommandContext, type GuideCommand } from "./contracts";
import { GuideRuntime, type GuideCommandResult } from "./guide-runtime";

export type VoiceCommandResult = {
  transcript: string;
  reply: string;
  audio: Buffer | Uint8Array | string;
  command: GuideCommand;
  result: GuideCommandResult;
};

export type VoiceCommandServiceOptions = {
  repository: CampusRepository;
  runtime: GuideRuntime;
  stt: SpeechToText;
  tts: TextToSpeech;
  fallback?: (transcript: string, campus: CampusGraph) => Promise<GuideCommand | undefined>;
};

export class VoiceCommandService {
  constructor(private readonly options: VoiceCommandServiceOptions) {}

  async process(audio: Buffer | Uint8Array | string): Promise<VoiceCommandResult> {
    const campus = this.options.repository.snapshot();
    const transcript = (await this.options.stt.transcribe(audio)).trim();
    if (!transcript) {
      throw new Error("Speech recognition returned empty text");
    }
    const command =
      parseGuideCommand(transcript, campus) ??
      (this.options.fallback ? await this.options.fallback(transcript, campus) : undefined);
    if (!command) {
      throw new Error("No guide command was recognized");
    }

    const result = await this.options.runtime.execute(command, createCommandContext("voice"), campus);
    const reply = renderVoiceCommandReply(result);
    const synthesized = await this.options.tts.speak(reply);
    return {
      transcript,
      reply,
      audio: synthesized,
      command,
      result
    };
  }
}

function renderVoiceCommandReply(result: GuideCommandResult): string {
  if (!result.ok || !result.route) {
    return result.message;
  }
  const unit = result.route.metric === "distance" ? "blocks" : "minutes";
  return [
    `Route: ${result.route.path.map((building) => building.name).join(" -> ")}`,
    `Total ${result.route.metric}: ${result.route.total} ${unit}`
  ].join("\n");
}
