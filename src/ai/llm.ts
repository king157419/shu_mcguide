import OpenAI from "openai";
import type { CampusGraph, RouteMetric } from "../index";
import type { NavigationIntent } from "./intent";

export type ChatCompletionClient = {
  chat: {
    completions: {
      create(options: {
        model: string;
        temperature: number;
        messages: Array<{ role: "system" | "user"; content: string }>;
      }): Promise<{ choices: Array<{ message?: { content?: string | null } }> }>;
    };
  };
};

export function createBuildingCatalogPrompt(campus: CampusGraph): string {
  const catalog = campus.buildings
    .map((building) => {
      const aliases = building.aliases?.length ? ` aliases=${building.aliases.join("|")}` : "";
      return `${building.id}: ${building.name}${aliases}`;
    })
    .join("\n");

  return [
    "You extract campus navigation intent.",
    "Return only JSON: {\"from\":\"building-id\",\"to\":\"building-id\",\"metric\":\"distance|time\"}.",
    "Use metric=time only when the user asks for fastest or shortest time; otherwise use distance.",
    "Known buildings:",
    catalog
  ].join("\n");
}

export async function parseNavigationIntentWithOpenAI(
  text: string,
  campus: CampusGraph,
  client: ChatCompletionClient,
  model = process.env.LLM_MODEL ?? "gpt-4.1-mini"
): Promise<NavigationIntent | undefined> {
  const response = await client.chat.completions.create({
    model,
    temperature: 0,
    messages: [
      { role: "system", content: createBuildingCatalogPrompt(campus) },
      { role: "user", content: text }
    ]
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    return undefined;
  }

  return validateIntent(parseJsonObject(content), campus);
}

export function createOpenAIChatClient(env: NodeJS.ProcessEnv = process.env): ChatCompletionClient | undefined {
  if (!env.OPENAI_API_KEY) {
    return undefined;
  }

  return new OpenAI({
    apiKey: env.OPENAI_API_KEY,
    baseURL: env.OPENAI_BASE_URL || undefined
  }) as unknown as ChatCompletionClient;
}

function parseJsonObject(content: string): unknown {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end < start) {
    throw new Error("LLM 未返回 JSON 对象");
  }

  return JSON.parse(content.slice(start, end + 1));
}

function validateIntent(value: unknown, campus: CampusGraph): NavigationIntent {
  if (!isObject(value)) {
    throw new Error("LLM 返回格式错误：必须是对象");
  }

  const from = readString(value, "from");
  const to = readString(value, "to");
  const metric = readString(value, "metric");
  validateBuildingId(from, campus);
  validateBuildingId(to, campus);
  if (metric !== "distance" && metric !== "time") {
    throw new Error(`LLM 返回了非法路线指标：${metric}`);
  }

  return { from, to, metric };
}

function validateBuildingId(id: string, campus: CampusGraph): void {
  if (!campus.buildings.some((building) => building.id === id)) {
    throw new Error(`LLM 返回了未知建筑编号：${id}`);
  }
}

function readString(value: Record<string, unknown>, key: string): string {
  const field = value[key];
  if (typeof field !== "string" || field.trim().length === 0) {
    throw new Error(`LLM 返回格式错误：${key} 必须是字符串`);
  }
  return field;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
