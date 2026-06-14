import "dotenv/config";
import { startControlServer, type ControlServerHandle } from "../adapters/http/control-server";
import { startMineflayerMovement, type MineflayerMovementHandle } from "../adapters/minecraft/lifecycle";
import { createOpenAIChatClient } from "../ai/llm";
import { GuideRuntime } from "../application/guide-runtime";
import { loadTourFile } from "../application/tours";
import { VoiceCommandService } from "../application/voice-command";
import {
  attachRuntimeChat,
  createBotLlmParser
} from "../minecraft/bot";
import { createOpenAIAudioClient, OpenAISpeechToText, OpenAITextToSpeech } from "../voice/openai-voice";
import { getVoiceConfig } from "../voice/voice";
import { FileCampusRepository } from "../ports/campus-repository";
import type { MovementPort } from "../ports/movement";

export type CrazyRuntimeOptions = {
  dataFile?: string;
  toursFile?: string;
  host?: string;
  port?: number;
  allowNonLoopback?: boolean;
  controlOnly?: boolean;
  movement?: MovementPort;
  minecraftHandle?: MineflayerMovementHandle;
  minecraft?: {
    host?: string;
    port?: number;
    username?: string;
    auth?: string;
  };
};

export type CrazyRuntimeHandle = {
  guide: GuideRuntime;
  control: ControlServerHandle;
  minecraft?: MineflayerMovementHandle;
  close(): Promise<void>;
};

export async function startCrazyRuntime(options: CrazyRuntimeOptions = {}): Promise<CrazyRuntimeHandle> {
  const dataFile = options.dataFile ?? process.env.CAMPUS_DATA ?? "data/shu-baoshan.sample.json";
  const toursFile = options.toursFile ?? process.env.CAMPUS_TOURS ?? "data/tours.sample.json";
  const repository = new FileCampusRepository(dataFile);
  const campus = repository.snapshot();
  const tours = loadTourFile(toursFile, campus);

  let minecraft: MineflayerMovementHandle | undefined;
  let movement = options.movement;
  const controlOnly = options.controlOnly ?? process.env.MC_CONTROL_ONLY !== "false";
  if (!movement && !controlOnly) {
    minecraft =
      options.minecraftHandle ??
      (await startMineflayerMovement({
        bot: {
          host: options.minecraft?.host ?? process.env.MC_HOST ?? "localhost",
          port: options.minecraft?.port ?? Number(process.env.MC_PORT ?? 25565),
          username: options.minecraft?.username ?? process.env.MC_USERNAME ?? "CampusGuideBot",
          auth: options.minecraft?.auth ?? process.env.MC_AUTH ?? "offline"
        }
      }));
    movement = minecraft.movement;
  }

  // 真实校园的命名建筑中心常落在 3D 楼体内，无法直接走进；带路只走路网段（去掉首尾建筑端点）。
  const guide = new GuideRuntime({ repository, movement, tours, trimBuildingEndpoints: true });
  const detachChat = minecraft
    ? attachRuntimeChat(
        minecraft.bot,
        guide,
        () => repository.snapshot(),
        {
          dataFile,
          llm: createBotLlmParser(createOpenAIChatClient()),
          playerPosition: async (username) => {
            const position = await minecraft?.movement.playerPosition(username);
            return position?.y === undefined
              ? undefined
              : { x: position.x, y: position.y, z: position.z };
          }
        }
      )
    : undefined;
  const audioClient = createOpenAIAudioClient();
  const voiceService = audioClient
    ? new VoiceCommandService({
        repository,
        runtime: guide,
        stt: new OpenAISpeechToText(audioClient, getVoiceConfig()),
        tts: new OpenAITextToSpeech(audioClient, getVoiceConfig())
      })
    : undefined;
  const control = await startControlServer({
    runtime: guide,
    repository,
    voiceService,
    host: options.host ?? process.env.CONTROL_HOST,
    port: options.port ?? optionalNumber(process.env.CONTROL_PORT),
    allowNonLoopback: options.allowNonLoopback ?? process.env.CONTROL_ALLOW_NON_LOOPBACK === "true"
  });

  let closed = false;
  return {
    guide,
    control,
    minecraft,
    async close() {
      if (closed) {
        return;
      }
      closed = true;
      detachChat?.();
      await guide.execute({ type: "stop" }, {
        commandId: "shutdown",
        source: "system",
        timestamp: Date.now()
      });
      await Promise.all([control.close(), minecraft?.stop()]);
    }
  };
}

function optionalNumber(value: string | undefined): number | undefined {
  if (value === undefined || value === "") {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(`Invalid port: ${value}`);
  }
  return parsed;
}

function parseCrazyArgs(argv: string[]): CrazyRuntimeOptions {
  const options: CrazyRuntimeOptions = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--control-only") {
      options.controlOnly = true;
    } else if (argument === "--with-minecraft") {
      options.controlOnly = false;
    } else if (argument === "--data") {
      options.dataFile = argv[++index];
    } else if (argument === "--tours") {
      options.toursFile = argv[++index];
    } else if (argument === "--port") {
      options.port = optionalNumber(argv[++index]);
    } else if (argument === "--host") {
      options.host = argv[++index];
    } else {
      throw new Error(`Unknown option: ${argument}`);
    }
  }
  return options;
}

async function runCrazy(): Promise<void> {
  const runtime = await startCrazyRuntime(parseCrazyArgs(process.argv.slice(2)));
  console.log(`Crazy Campus Nav control center: ${runtime.control.url}`);
  console.log(`Minecraft movement: ${runtime.minecraft ? "connected" : "control-only"}`);

  const shutdown = async () => {
    await runtime.close();
    process.exitCode = 0;
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}

if (process.argv[1]?.endsWith("crazy.ts") || process.argv[1]?.endsWith("crazy.js")) {
  runCrazy().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
