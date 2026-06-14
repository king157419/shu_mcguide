import { addOrUpdateBuilding, addRoad, appendRoadPathPoint } from "../campus-editor";
import type { CampusGraph, MinecraftCoordinate } from "../index";

export type PlayerPosition = {
  x: number;
  y: number;
  z: number;
};

export type SurveyChatCommand =
  | {
      type: "building";
      id: string;
      name: string;
      aliases?: string[];
    }
  | {
      type: "road";
      from: string;
      to: string;
      distance: number;
      time?: number;
      path?: MinecraftCoordinate[];
    }
  | {
      type: "roadPathPoint";
      from: string;
      to: string;
    }
  | {
      type: "position";
    };

export type SurveyChatResult = {
  handled: boolean;
  reply?: string;
  campus?: CampusGraph;
};

export function parseSurveyChatCommand(message: string): SurveyChatCommand | undefined {
  const parts = message.trim().split(/\s+/).filter(Boolean);
  const [command, ...rest] = parts;

  if (command === "当前位置" || command === "pos") {
    return { type: "position" };
  }

  if (command === "记录建筑" || command === "mark-building") {
    const [id, name, ...options] = rest;
    if (!id || !name) {
      throw new Error("记录建筑格式：记录建筑 <id> <名称> [aliases=别名1,别名2]");
    }
    return {
      type: "building",
      id,
      name,
      aliases: parseAliases(options)
    };
  }

  if (command === "记录道路" || command === "mark-road") {
    const [from, to, distanceText, ...tail] = rest;
    if (!from || !to || !distanceText) {
      throw new Error("记录道路格式：记录道路 <from> <to> <distance> [time] [path=x,y,z;x,y,z]");
    }

    const { time, options } = parseRoadTail(tail);
    return {
      type: "road",
      from,
      to,
      distance: readPositiveNumber(distanceText, "distance"),
      time,
      path: parsePathOption(options)
    };
  }

  if (command === "记录路点" || command === "mark-road-point") {
    const [from, to] = rest;
    if (!from || !to) {
      throw new Error("记录路点格式：记录路点 <from> <to>");
    }
    return {
      type: "roadPathPoint",
      from,
      to
    };
  }

  return undefined;
}

export function applySurveyChatCommand(
  campus: CampusGraph,
  message: string,
  position?: PlayerPosition
): SurveyChatResult {
  const command = parseSurveyChatCommand(message);
  if (!command) {
    return { handled: false };
  }

  if (command.type === "position") {
    const rounded = requireRoundedPosition(position);
    return {
      handled: true,
      reply: `当前位置：${formatPosition(rounded)}`
    };
  }

  if (command.type === "building") {
    const rounded = requireRoundedPosition(position);
    const updated = addOrUpdateBuilding(campus, {
      id: command.id,
      name: command.name,
      aliases: command.aliases,
      mc: rounded
    });
    return {
      handled: true,
      reply: `已记录建筑：${command.name} (${command.id}) @ ${formatPosition(rounded)}`,
      campus: updated
    };
  }

  if (command.type === "roadPathPoint") {
    const rounded = requireRoundedPosition(position);
    const updated = appendRoadPathPoint(campus, command.from, command.to, rounded);
    return {
      handled: true,
      reply: `已记录路点：${command.from} -> ${command.to} @ ${formatPosition(rounded)}`,
      campus: updated
    };
  }

  const updated = addRoad(campus, {
    from: command.from,
    to: command.to,
    distance: command.distance,
    time: command.time,
    path: command.path
  });
  return {
    handled: true,
    reply: `已记录道路：${command.from} -> ${command.to}`,
    campus: updated
  };
}

function parseRoadTail(tail: string[]): { time?: number; options: string[] } {
  const [first, ...rest] = tail;
  if (first === undefined || first.includes("=")) {
    return { options: tail };
  }
  return {
    time: readPositiveNumber(first, "time"),
    options: rest
  };
}

function parseAliases(options: string[]): string[] | undefined {
  const aliasesOption = options.find((option) => option.startsWith("aliases="));
  if (!aliasesOption) {
    return undefined;
  }
  const aliases = aliasesOption
    .slice("aliases=".length)
    .split(",")
    .map((alias) => alias.trim())
    .filter(Boolean);
  return aliases.length > 0 ? aliases : undefined;
}

function parsePathOption(options: string[]): MinecraftCoordinate[] | undefined {
  const pathOption = options.find((option) => option.startsWith("path="));
  if (!pathOption) {
    return undefined;
  }
  return parsePathCoordinates(pathOption.slice("path=".length));
}

function parsePathCoordinates(raw: string): MinecraftCoordinate[] {
  const chunks = raw
    .split(";")
    .map((chunk) => chunk.trim())
    .filter(Boolean);
  if (chunks.length === 0) {
    throw new Error("path 不能为空");
  }
  return chunks.map(parseCoordinate);
}

function parseCoordinate(raw: string, index: number): MinecraftCoordinate {
  const parts = raw.split(",").map((part) => part.trim());
  if (parts.length !== 3) {
    throw new Error(`path[${index}] 格式错误：请使用 x,y,z`);
  }

  const [x, y, z] = parts.map(Number);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    throw new Error(`path[${index}] 格式错误：x、y、z 必须是数字`);
  }
  return { x, y, z };
}

function readPositiveNumber(value: string, name: string): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`${name} 必须是正数`);
  }
  return number;
}

function requireRoundedPosition(position: PlayerPosition | undefined): PlayerPosition {
  if (!position) {
    throw new Error("无法获取玩家当前位置");
  }

  return {
    x: Math.round(position.x),
    y: Math.round(position.y),
    z: Math.round(position.z)
  };
}

function formatPosition(position: PlayerPosition): string {
  return `${position.x},${position.y},${position.z}`;
}
