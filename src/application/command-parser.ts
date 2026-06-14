import { parseNavigationIntent } from "../ai/intent";
import type { CampusGraph, RouteMetric } from "../index";
import type { GuideCommand } from "./contracts";

export function parseGuideCommand(message: string, campus: CampusGraph): GuideCommand | undefined {
  const trimmed = message.trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  const [keyword, ...args] = parts;
  const normalizedKeyword = keyword?.toLowerCase();

  if (normalizedKeyword === "stop" || keyword === "停止" || keyword === "停下") {
    return { type: "stop" };
  }
  if (normalizedKeyword === "status" || keyword === "状态") {
    return { type: "status" };
  }
  if (normalizedKeyword === "follow" || keyword === "跟随") {
    return args[0] ? { type: "follow", player: args[0] } : undefined;
  }
  if (normalizedKeyword === "tour" || keyword === "游览") {
    return args[0] ? { type: "tour", tourId: args[0] } : undefined;
  }

  const explicit = parseExplicitRoute(normalizedKeyword, keyword, args);
  if (explicit) {
    return explicit;
  }

  const intent = parseNavigationIntent(trimmed, campus);
  if (!intent) {
    return undefined;
  }
  return {
    type: requestsPhysicalGuidance(trimmed) ? "guide" : "navigate",
    ...intent
  };
}

function parseExplicitRoute(
  normalizedKeyword: string | undefined,
  keyword: string | undefined,
  args: string[]
): GuideCommand | undefined {
  const routeType =
    normalizedKeyword === "guide" || keyword === "带路" || keyword === "引路"
      ? "guide"
      : normalizedKeyword === "nav" || normalizedKeyword === "navigate" || keyword === "导航"
        ? "navigate"
        : undefined;
  const metric: RouteMetric =
    normalizedKeyword === "fast" || normalizedKeyword === "guide-fast" || keyword === "最快"
      ? "time"
      : "distance";
  const type = routeType ?? (normalizedKeyword === "fast" ? "navigate" : normalizedKeyword === "guide-fast" ? "guide" : undefined);
  if (!type) {
    return undefined;
  }
  if (args.length > 2) {
    return undefined;
  }

  if (args.length >= 2) {
    return { type, from: args[0], to: args[1], metric };
  }
  if (args.length === 1) {
    return { type, to: args[0], metric };
  }
  return undefined;
}

export function requestsPhysicalGuidance(message: string): boolean {
  return /带我去|引路|带路|guide\s+me|lead\s+me/i.test(message);
}
