import { addOrUpdateBuilding, addRoad } from "./campus-editor";
import { loadOrCreateCampusFile, writeCampusFile } from "./campus-file";
import type { MinecraftCoordinate } from "./index";

type BuildingCommand = {
  type: "building";
  dataFile: string;
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  aliases?: string[];
};

type RoadCommand = {
  type: "road";
  dataFile: string;
  from: string;
  to: string;
  distance: number;
  time?: number;
  path?: MinecraftCoordinate[];
};

export type SurveyCommand = BuildingCommand | RoadCommand;

const DEFAULT_DATA_FILE = "data/shu-baoshan.sample.json";

export function parseSurveyArgs(argv: string[]): SurveyCommand {
  const [type, ...rest] = argv;
  if (type !== "building" && type !== "road") {
    throw new Error("请使用 building 或 road 子命令");
  }

  const values = parseKeyValues(rest);
  if (type === "building") {
    return {
      type,
      dataFile: values.get("data") ?? DEFAULT_DATA_FILE,
      id: requireValue(values, "id"),
      name: requireValue(values, "name"),
      x: readNumber(values, "x"),
      y: readNumber(values, "y"),
      z: readNumber(values, "z"),
      aliases: splitAliases(values.get("aliases"))
    };
  }

  return {
    type,
    dataFile: values.get("data") ?? DEFAULT_DATA_FILE,
    from: requireValue(values, "from"),
    to: requireValue(values, "to"),
    distance: readNumber(values, "distance"),
    time: values.has("time") ? readNumber(values, "time") : undefined,
    path: values.has("path") ? parsePathCoordinates(requireValue(values, "path")) : undefined
  };
}

export function runSurveyCommand(argv = process.argv.slice(2)): string {
  const command = parseSurveyArgs(argv);
  const campus = loadOrCreateCampusFile(command.dataFile);
  const updated =
    command.type === "building"
      ? addOrUpdateBuilding(campus, {
          id: command.id,
          name: command.name,
          aliases: command.aliases,
          mc: { x: command.x, y: command.y, z: command.z }
        })
      : addRoad(campus, {
          from: command.from,
          to: command.to,
          distance: command.distance,
          time: command.time,
          path: command.path
        });

  writeCampusFile(command.dataFile, updated);

  return command.type === "building"
    ? `已记录建筑：${command.name} (${command.id})`
    : `已记录道路：${command.from} -> ${command.to}`;
}

function parseKeyValues(args: string[]): Map<string, string> {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!key?.startsWith("--") || value === undefined || value.startsWith("--")) {
      throw new Error("参数格式错误：请使用 --key value");
    }
    values.set(key.slice(2), value);
  }
  return values;
}

function requireValue(values: Map<string, string>, key: string): string {
  const value = values.get(key);
  if (!value) {
    throw new Error(`缺少参数：--${key}`);
  }
  return value;
}

function readNumber(values: Map<string, string>, key: string): number {
  const raw = requireValue(values, key);
  const number = Number(raw);
  if (!Number.isFinite(number)) {
    throw new Error(`参数必须是数字：--${key}`);
  }
  return number;
}

function splitAliases(raw: string | undefined): string[] | undefined {
  if (!raw) {
    return undefined;
  }
  const aliases = raw
    .split(",")
    .map((alias) => alias.trim())
    .filter(Boolean);
  return aliases.length > 0 ? aliases : undefined;
}

function parsePathCoordinates(raw: string): MinecraftCoordinate[] {
  const chunks = raw
    .split(";")
    .map((chunk) => chunk.trim())
    .filter(Boolean);
  if (chunks.length === 0) {
    throw new Error("path 参数不能为空");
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

if (process.argv[1]?.endsWith("survey-cli.ts") || process.argv[1]?.endsWith("survey-cli.js")) {
  try {
    console.log(runSurveyCommand());
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    console.error(`采点失败：${text}`);
    process.exitCode = 1;
  }
}
