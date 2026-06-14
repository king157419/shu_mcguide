import "dotenv/config";
import { startMineflayerMovement } from "../adapters/minecraft/lifecycle";
import { createOpenAIChatClient, parseNavigationIntentWithOpenAI, type ChatCompletionClient } from "../ai/llm";
import { parseNavigationIntent } from "../ai/intent";
import { parseGuideCommand } from "../application/command-parser";
import { createCommandContext } from "../application/contracts";
import { GuideRuntime, type GuideCommandResult } from "../application/guide-runtime";
import { loadCampusFile } from "../campus-data";
import { loadOrCreateCampusFile, writeCampusFile } from "../campus-file";
import { findRoute, type CampusGraph, type RouteMetric } from "../index";
import { FileCampusRepository } from "../ports/campus-repository";
import { applySurveyChatCommand, type PlayerPosition, type SurveyChatResult } from "./survey-chat";
import { formatWaypointPath, routeToWaypoints } from "./waypoints";

type NavigationChat = {
  from: string;
  to: string;
  metric: RouteMetric;
};

type LlmIntentParser = (message: string, campus: CampusGraph) => Promise<NavigationChat | undefined>;
type RuntimeChatHandler = (username: string, message: string) => Promise<string | undefined>;
type ChatListener = (username: string, message: string) => Promise<void>;

export type RuntimeChatBotSurface = {
  username?: string;
  chat(message: string): void;
  on(event: "chat", listener: ChatListener): void;
  removeListener(event: "chat", listener: ChatListener): void;
};

export type RuntimeChatAttachmentOptions = {
  dataFile?: string;
  playerPosition?: (username: string) => Promise<PlayerPosition | undefined>;
  llm?: LlmIntentParser;
  announce?: boolean;
};

const DEFAULT_DATA_FILE = "data/shu-baoshan.sample.json";

export function parseNavigationChat(message: string): NavigationChat | undefined {
  const parts = message.trim().split(/\s+/).filter(Boolean);
  const [command, from, to] = parts;

  if ((command === "导航" || command === "nav") && from && to) {
    return { from, to, metric: "distance" };
  }

  if ((command === "最快" || command === "fast") && from && to) {
    return { from, to, metric: "time" };
  }

  return undefined;
}

export function createNavigationReply(message: string, dataFile = DEFAULT_DATA_FILE): string | undefined {
  const campus = loadCampusFile(dataFile);
  const parsed = parseNavigationChat(message) ?? parseNavigationIntent(message, campus);
  return parsed ? renderLegacyNavigationReply(campus, parsed) : undefined;
}

export async function createNavigationReplyAsync(
  message: string,
  dataFile = DEFAULT_DATA_FILE,
  llm?: LlmIntentParser
): Promise<string | undefined> {
  const campus = loadCampusFile(dataFile);
  const parsed =
    parseNavigationChat(message) ??
    parseNavigationIntent(message, campus) ??
    (llm ? await llm(message, campus) : undefined);
  return parsed ? renderLegacyNavigationReply(campus, parsed) : undefined;
}

export function handleSurveyChatMessage(
  message: string,
  dataFile = DEFAULT_DATA_FILE,
  position?: PlayerPosition
): SurveyChatResult {
  const campus = loadOrCreateCampusFile(dataFile);
  const result = applySurveyChatCommand(campus, message, position);
  if (result.handled && result.campus) {
    writeCampusFile(dataFile, result.campus);
  }
  return result;
}

export function createRuntimeChatHandler(
  runtime: GuideRuntime,
  campusSnapshot: () => CampusGraph
): RuntimeChatHandler {
  return async (username, message) => {
    const campus = campusSnapshot();
    const command = parseGuideCommand(message, campus);
    if (!command) {
      return undefined;
    }
    const result = await runtime.execute(
      command,
      createCommandContext("chat", { requestedBy: username }),
      campus
    );
    return renderRuntimeResult(result);
  };
}

export function attachRuntimeChat(
  bot: RuntimeChatBotSurface,
  runtime: GuideRuntime,
  campusSnapshot: () => CampusGraph,
  options: RuntimeChatAttachmentOptions = {}
): () => void {
  const chatHandler = createRuntimeChatHandler(runtime, campusSnapshot);
  const listener: ChatListener = async (username, message) => {
    if (username === bot.username) {
      return;
    }
    try {
      if (options.dataFile) {
        const position = await options.playerPosition?.(username);
        const survey = handleSurveyChatMessage(message, options.dataFile, position);
        if (survey.handled) {
          if (survey.reply) bot.chat(survey.reply);
          return;
        }
      }

      let reply = await chatHandler(username, message);
      if (!reply && options.llm) {
        const campus = campusSnapshot();
        const intent = await options.llm(message, campus);
        if (intent) {
          const result = await runtime.execute(
            { type: "navigate", ...intent },
            createCommandContext("chat", { requestedBy: username }),
            campus
          );
          reply = renderRuntimeResult(result);
        }
      }
      if (reply) {
        for (const line of reply.split("\n").slice(0, 3)) {
          bot.chat(line);
        }
      }
    } catch (error) {
      bot.chat(`Navigation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  bot.on("chat", listener);
  if (options.announce !== false) {
    bot.chat("Campus guide online: nav/guide/follow/tour/stop/status");
  }
  return () => bot.removeListener("chat", listener);
}

export async function startGuideBot(): Promise<void> {
  const dataFile = process.env.CAMPUS_DATA ?? DEFAULT_DATA_FILE;
  const repository = new FileCampusRepository(dataFile);
  const handle = await startMineflayerMovement({
    bot: {
      host: process.env.MC_HOST ?? "localhost",
      port: Number(process.env.MC_PORT ?? 25565),
      username: process.env.MC_USERNAME ?? "CampusGuideBot",
      auth: process.env.MC_AUTH ?? "offline"
    }
  });
  const runtime = new GuideRuntime({ repository, movement: handle.movement });
  const llm = createBotLlmParser(createOpenAIChatClient());

  attachRuntimeChat(handle.bot, runtime, () => repository.snapshot(), {
    dataFile,
    llm,
    playerPosition: async (username) => {
      const position = await handle.movement.playerPosition(username);
      return position?.y === undefined
        ? undefined
        : { x: position.x, y: position.y, z: position.z };
    }
  });
}

function renderLegacyNavigationReply(campus: CampusGraph, parsed: NavigationChat): string {
  const route = findRoute(campus, parsed.from, parsed.to, parsed.metric);
  const waypoints = routeToWaypoints(route);
  const totalLabel = parsed.metric === "distance" ? "总距离" : "总时间";
  const unit = parsed.metric === "distance" ? "米" : "分钟";

  return [
    `路线：${route.path.map((building) => building.name).join(" -> ")}`,
    `${totalLabel}：${route.total} ${unit}`,
    `坐标：${formatWaypointPath(waypoints)}`
  ].join("\n");
}

function renderRuntimeResult(result: GuideCommandResult): string {
  if (!result.route) {
    return `${result.message}\n状态：${result.state.mode} / ${result.state.connectivity}`;
  }
  const unit = result.route.metric === "distance" ? "米" : "分钟";
  return [
    `路线：${result.route.path.map((building) => building.name).join(" -> ")}`,
    `总${result.route.metric === "distance" ? "距离" : "时间"}：${result.route.total} ${unit}`,
    `状态：${result.state.mode} / ${result.state.connectivity}`
  ].join("\n");
}

export function createBotLlmParser(client: ChatCompletionClient | undefined): LlmIntentParser | undefined {
  return client ? (message, campus) => parseNavigationIntentWithOpenAI(message, campus, client) : undefined;
}

if (process.argv[1]?.endsWith("bot.ts") || process.argv[1]?.endsWith("bot.js")) {
  startGuideBot().catch((error) => {
    console.error(`Startup failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
