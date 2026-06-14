import { readFileSync } from "node:fs";
import type { Building, CampusGraph, MinecraftCoordinate, Road } from "./index";

export function loadCampusFile(filePath: string): CampusGraph {
  const raw = readFileSync(filePath, "utf8");
  return parseCampus(JSON.parse(stripBom(raw)));
}

function stripBom(raw: string): string {
  return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
}

export function parseCampus(input: unknown): CampusGraph {
  if (!isObject(input)) {
    throw new Error("地图文件格式错误：根节点必须是对象");
  }

  const buildingsInput = input.buildings;
  const roadsInput = input.roads;
  if (!Array.isArray(buildingsInput)) {
    throw new Error("地图文件格式错误：buildings 必须是数组");
  }
  if (!Array.isArray(roadsInput)) {
    throw new Error("地图文件格式错误：roads 必须是数组");
  }

  const buildings = buildingsInput.map(parseBuilding);
  const ids = new Set<string>();
  for (const building of buildings) {
    if (ids.has(building.id)) {
      throw new Error(`建筑编号重复：${building.id}`);
    }
    ids.add(building.id);
  }

  const roads = roadsInput.map(parseRoad);
  for (const road of roads) {
    if (!ids.has(road.from) || !ids.has(road.to)) {
      throw new Error(`道路端点不存在：${road.from} -> ${road.to}`);
    }
  }

  return { buildings, roads };
}

function parseBuilding(input: unknown): Building {
  if (!isObject(input)) {
    throw new Error("建筑信息格式错误：每个建筑必须是对象");
  }
  if (!isNonEmptyString(input.id)) {
    throw new Error("建筑信息格式错误：id 必须是非空字符串");
  }
  if (!isNonEmptyString(input.name)) {
    throw new Error(`建筑信息格式错误：${input.id} 的 name 必须是非空字符串`);
  }

  const building: Building = {
    id: input.id,
    name: input.name
  };

  if (input.aliases !== undefined) {
    if (!Array.isArray(input.aliases) || !input.aliases.every(isNonEmptyString)) {
      throw new Error(`建筑信息格式错误：${input.id} 的 aliases 必须是字符串数组`);
    }
    building.aliases = input.aliases;
  }

  if (input.mc !== undefined) {
    building.mc = parseOptionalBuildingCoordinate(input.mc, input.id);
  }

  return building;
}

function parseRoad(input: unknown): Road {
  if (!isObject(input)) {
    throw new Error("道路信息格式错误：每条道路必须是对象");
  }
  if (!isNonEmptyString(input.from) || !isNonEmptyString(input.to)) {
    throw new Error("道路信息格式错误：from 和 to 必须是非空字符串");
  }
  if (!isPositiveNumber(input.distance)) {
    throw new Error(`道路距离必须为正数：${input.from} -> ${input.to}`);
  }

  const road: Road = {
    from: input.from,
    to: input.to,
    distance: input.distance
  };

  if (input.time !== undefined) {
    if (!isPositiveNumber(input.time)) {
      throw new Error(`道路时间必须为正数：${input.from} -> ${input.to}`);
    }
    road.time = input.time;
  }

  if (input.bidirectional !== undefined) {
    if (typeof input.bidirectional !== "boolean") {
      throw new Error(`道路方向格式错误：${input.from} -> ${input.to} 的 bidirectional 必须是布尔值`);
    }
    road.bidirectional = input.bidirectional;
  }

  if (input.path !== undefined) {
    road.path = parseRoadPath(input.path, input.from, input.to);
  }

  return road;
}

function parseOptionalBuildingCoordinate(input: unknown, buildingId: string): MinecraftCoordinate {
  if (!isObject(input) || !isFiniteNumber(input.x) || !isFiniteNumber(input.z)) {
    throw new Error(`建筑信息格式错误：${buildingId} 的 mc 坐标必须包含数字 x 和 z`);
  }

  const coordinate: MinecraftCoordinate = {
    x: input.x,
    z: input.z
  };

  if (input.y !== undefined) {
    if (!isFiniteNumber(input.y)) {
      throw new Error(`建筑信息格式错误：${buildingId} 的 mc.y 必须是数字`);
    }
    coordinate.y = input.y;
  }

  return coordinate;
}

function parseRoadPath(input: unknown, from: string, to: string): MinecraftCoordinate[] {
  if (!Array.isArray(input)) {
    throw new Error(`道路路径点格式错误：${from} -> ${to} 的 path 必须是数组`);
  }

  return input.map((point, index) => {
    if (!isObject(point) || !isFiniteNumber(point.x) || !isFiniteNumber(point.y) || !isFiniteNumber(point.z)) {
      throw new Error(`道路路径点格式错误：${from} -> ${to} 的 path[${index}] 必须包含数字 x、y、z`);
    }
    return {
      x: point.x,
      y: point.y,
      z: point.z
    };
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}
