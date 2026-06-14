import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { parseGuideCommand } from "../../application/command-parser";
import { createCommandContext, type GuideCommand } from "../../application/contracts";
import type { GuideEvent } from "../../application/events";
import type { GuideCommandResult, GuideRuntime } from "../../application/guide-runtime";
import type { CampusRepository } from "../../ports/campus-repository";
import type { SpeechToText, TextToSpeech } from "../../voice/voice";
import type { VoiceCommandService } from "../../application/voice-command";
import { CONTROL_CENTER_CSS, CONTROL_CENTER_HTML, CONTROL_CENTER_JS } from "./control-center";

const JSON_LIMIT = 64 * 1024;
const VOICE_LIMIT = 10 * 1024 * 1024;

export type ControlVoiceDependencies = {
  stt: SpeechToText;
  tts: TextToSpeech;
};

export type ControlServerOptions = {
  runtime: GuideRuntime;
  repository: CampusRepository;
  voice?: ControlVoiceDependencies;
  voiceService?: VoiceCommandService;
  host?: string;
  port?: number;
  allowNonLoopback?: boolean;
};

export type ControlServerHandle = {
  server: Server;
  host: string;
  port: number;
  url: string;
  close(): Promise<void>;
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export async function startControlServer(options: ControlServerOptions): Promise<ControlServerHandle> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 4317;
  if (!isLoopback(host) && !options.allowNonLoopback) {
    throw new Error("Non-loopback control server binding requires explicit enablement");
  }

  const eventResponses = new Set<ServerResponse>();
  const server = createServer((request, response) => {
    void handleRequest(request, response, options, eventResponses).catch((error) => {
      sendError(response, error);
    });
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => reject(error);
    server.once("error", onError);
    server.listen(port, host, () => {
      server.off("error", onError);
      resolve();
    });
  });

  const address = server.address() as AddressInfo;
  const url = `http://${host}:${address.port}`;
  return {
    server,
    host,
    port: address.port,
    url,
    close: async () => {
      for (const response of eventResponses) {
        response.end();
      }
      eventResponses.clear();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
        server.closeAllConnections?.();
      });
    }
  };
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  options: ControlServerOptions,
  eventResponses: Set<ServerResponse>
): Promise<void> {
  const method = request.method ?? "GET";
  const path = new URL(request.url ?? "/", "http://control.local").pathname;

  if (method === "GET" && path === "/") {
    return sendText(response, 200, "text/html; charset=utf-8", CONTROL_CENTER_HTML);
  }
  if (method === "GET" && path === "/control-center.css") {
    return sendText(response, 200, "text/css; charset=utf-8", CONTROL_CENTER_CSS);
  }
  if (method === "GET" && path === "/control-center.js") {
    return sendText(response, 200, "text/javascript; charset=utf-8", CONTROL_CENTER_JS);
  }
  if (method === "GET" && path === "/api/status") {
    return sendJson(response, 200, options.runtime.status());
  }
  if (method === "GET" && path === "/api/bot") {
    return sendJson(response, 200, (await options.runtime.botPosition()) ?? {});
  }
  if (method === "GET" && path === "/api/campus") {
    return sendJson(response, 200, options.repository.snapshot());
  }
  if (method === "GET" && path === "/api/tours") {
    return sendJson(response, 200, options.runtime.listTours());
  }
  if (method === "GET" && path === "/api/events") {
    return openEventStream(request, response, options.runtime, eventResponses);
  }
  if (method === "POST" && path === "/api/route-preview") {
    const body = await readJsonBody(request);
    const command = validateRoutePreview(body);
    return executeCommand(response, options.runtime, command, requestedBy(body));
  }
  if (method === "POST" && path === "/api/commands") {
    const body = await readJsonBody(request);
    const command = validateCommand(isRecord(body) && "command" in body ? body.command : body);
    return executeCommand(response, options.runtime, command, requestedBy(body));
  }
  if (method === "POST" && path === "/api/voice") {
    return handleVoice(request, response, options);
  }
  throw new HttpError(404, "not_found", `No route for ${method} ${path}`);
}

async function executeCommand(
  response: ServerResponse,
  runtime: GuideRuntime,
  command: GuideCommand,
  requester?: string
): Promise<void> {
  const result = await runtime.execute(command, createCommandContext("http", { requestedBy: requester }));
  if (!result.ok) {
    const status = result.errorCode === "movement_unavailable" || result.errorCode === "cancelled" ? 409 : 422;
    return sendJson(response, status, {
      error: { code: result.errorCode ?? "command_failed", message: result.message },
      result
    });
  }
  sendJson(response, 200, result);
}

async function handleVoice(
  request: IncomingMessage,
  response: ServerResponse,
  options: ControlServerOptions
): Promise<void> {
  const audio = await readBody(request, VOICE_LIMIT, "Voice upload exceeds 10 MiB");
  if (options.voiceService) {
    const payload = await options.voiceService.process(audio);
    const responsePayload = {
      ...payload,
      audio: toBuffer(payload.audio).toString("base64")
    };
    if (!payload.result.ok) {
      return sendJson(response, payload.result.errorCode === "movement_unavailable" ? 409 : 422, {
        error: { code: payload.result.errorCode ?? "command_failed", message: payload.result.message },
        ...responsePayload
      });
    }
    return sendJson(response, 200, responsePayload);
  }
  if (!options.voice) {
    throw new HttpError(503, "voice_unavailable", "Voice dependencies are not configured");
  }
  const campus = options.repository.snapshot();
  const transcript = await options.voice.stt.transcribe(audio);
  const command = parseGuideCommand(transcript, campus);
  if (!command) {
    throw new HttpError(422, "unrecognized_command", "Voice transcript did not contain a recognized command");
  }
  const result = await options.runtime.execute(command, createCommandContext("voice"));
  const reply = renderVoiceReply(result);
  const speech = await options.voice.tts.speak(reply);
  const payload = {
    transcript,
    reply,
    audio: toBuffer(speech).toString("base64"),
    result
  };
  if (!result.ok) {
    return sendJson(response, result.errorCode === "movement_unavailable" ? 409 : 422, {
      error: { code: result.errorCode ?? "command_failed", message: result.message },
      ...payload
    });
  }
  sendJson(response, 200, payload);
}

function openEventStream(
  request: IncomingMessage,
  response: ServerResponse,
  runtime: GuideRuntime,
  eventResponses: Set<ServerResponse>
): void {
  response.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive"
  });
  response.flushHeaders();
  eventResponses.add(response);

  const cursor = parseEventCursor(request.headers["last-event-id"]);
  for (const event of runtime.events.list(cursor)) {
    writeEvent(response, event);
  }
  const unsubscribe = runtime.events.subscribe((event) => writeEvent(response, event));
  const keepAlive = setInterval(() => response.write(": keep-alive\n\n"), 15_000);
  request.on("close", () => {
    clearInterval(keepAlive);
    unsubscribe();
    eventResponses.delete(response);
  });
}

function writeEvent(response: ServerResponse, event: GuideEvent): void {
  response.write(`id: ${event.sequence}\ndata: ${JSON.stringify(event)}\n\n`);
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const bytes = await readBody(request, JSON_LIMIT, "JSON body exceeds 64 KiB");
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON");
  }
}

function readBody(request: IncomingMessage, limit: number, message: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const contentLength = Number(request.headers["content-length"]);
    if (Number.isFinite(contentLength) && contentLength > limit) {
      request.resume();
      reject(new HttpError(413, "payload_too_large", message));
      return;
    }

    const chunks: Buffer[] = [];
    let length = 0;
    let tooLarge = false;
    request.on("data", (chunk: Buffer) => {
      length += chunk.length;
      if (length > limit) {
        tooLarge = true;
        chunks.length = 0;
      } else if (!tooLarge) {
        chunks.push(Buffer.from(chunk));
      }
    });
    request.on("end", () => {
      if (tooLarge) {
        reject(new HttpError(413, "payload_too_large", message));
      } else {
        resolve(Buffer.concat(chunks));
      }
    });
    request.on("error", reject);
  });
}

function validateRoutePreview(value: unknown): GuideCommand {
  if (!isRecord(value)) {
    throw invalidRequest("Route preview body must be an object");
  }
  return validateCommand({ ...value, type: "navigate" });
}

function validateCommand(value: unknown): GuideCommand {
  if (!isRecord(value) || typeof value.type !== "string") {
    throw invalidRequest("Command must include a valid type");
  }
  switch (value.type) {
    case "navigate":
    case "guide":
      if (typeof value.to !== "string" || !isMetric(value.metric) || (value.from !== undefined && typeof value.from !== "string")) {
        throw invalidRequest(`${value.type} requires to, metric, and an optional from`);
      }
      return { type: value.type, from: value.from as string | undefined, to: value.to, metric: value.metric };
    case "follow":
      if (typeof value.player !== "string") throw invalidRequest("follow requires player");
      return { type: "follow", player: value.player };
    case "tour":
      if (typeof value.tourId !== "string") throw invalidRequest("tour requires tourId");
      return { type: "tour", tourId: value.tourId };
    case "stop":
    case "status":
      return { type: value.type };
    default:
      throw invalidRequest(`Unknown command type: ${value.type}`);
  }
}

function requestedBy(value: unknown): string | undefined {
  return isRecord(value) && typeof value.requestedBy === "string" ? value.requestedBy : undefined;
}

function renderVoiceReply(result: GuideCommandResult): string {
  if (!result.route) {
    return result.message;
  }
  const path = result.route.path.map((building) => building.name).join(" -> ");
  return `${result.message}: ${path}. Total ${result.route.total} ${result.route.metric}.`;
}

function parseEventCursor(value: string | string[] | undefined): number {
  const parsed = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function isLoopback(host: string): boolean {
  return host === "127.0.0.1" || host === "::1" || host === "localhost";
}

function isMetric(value: unknown): value is "distance" | "time" {
  return value === "distance" || value === "time";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toBuffer(value: Buffer | Uint8Array | string): Buffer {
  return typeof value === "string" ? Buffer.from(value) : Buffer.from(value);
}

function invalidRequest(message: string): HttpError {
  return new HttpError(400, "invalid_request", message);
}

function sendError(response: ServerResponse, error: unknown): void {
  if (response.headersSent) {
    response.end();
    return;
  }
  if (error instanceof HttpError) {
    sendJson(response, error.status, { error: { code: error.code, message: error.message } });
    return;
  }
  sendJson(response, 500, {
    error: {
      code: "internal_error",
      message: error instanceof Error ? error.message : "Internal server error"
    }
  });
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body)
  });
  response.end(body);
}

function sendText(response: ServerResponse, status: number, contentType: string, body: string): void {
  response.writeHead(status, {
    "content-type": contentType,
    "content-length": Buffer.byteLength(body)
  });
  response.end(body);
}
