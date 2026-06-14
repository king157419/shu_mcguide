import { randomUUID } from "node:crypto";
import type { RouteMetric } from "../index";

export type CommandSource = "chat" | "http" | "voice" | "system";

export type CommandContext = {
  commandId: string;
  source: CommandSource;
  requestedBy?: string;
  timestamp: number;
};

export type RouteCommand = {
  from?: string;
  to: string;
  metric: RouteMetric;
};

export type GuideCommand =
  | ({ type: "navigate" } & RouteCommand)
  | ({ type: "guide" } & RouteCommand)
  | { type: "follow"; player: string }
  | { type: "tour"; tourId: string }
  | { type: "stop" }
  | { type: "status" };

export type GuideMode = "idle" | "navigating" | "following" | "touring";
export type GuideConnectivity = "control-only" | "connecting" | "connected" | "disconnected";

export type GuideState = {
  mode: GuideMode;
  connectivity: GuideConnectivity;
  activeCommandId?: string;
  lastError?: string;
};

export type TourDefinition = {
  id: string;
  name: string;
  stops: string[];
  metric: RouteMetric;
  announcements?: Record<string, string>;
};

export type MovementFailureKind = "cancelled" | "retryable" | "terminal";

export class MovementFailure extends Error {
  constructor(
    readonly kind: MovementFailureKind,
    message: string,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = "MovementFailure";
  }
}

export function createCommandContext(
  source: CommandSource,
  options: {
    commandId?: string;
    requestedBy?: string;
    timestamp?: number;
  } = {}
): CommandContext {
  return {
    commandId: options.commandId ?? randomUUID(),
    source,
    requestedBy: options.requestedBy,
    timestamp: options.timestamp ?? Date.now()
  };
}
