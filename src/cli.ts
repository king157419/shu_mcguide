import { loadCampusFile } from "./campus-data";
import {
  compareAlgorithms,
  searchRoute,
  type RouteMetric,
  type RouteResult,
  type SearchAlgorithm
} from "./index";

export type CliArgs = {
  dataFile: string;
  from: string;
  to: string;
  metric: RouteMetric;
  algorithm?: SearchAlgorithm;
  compare?: boolean;
};

const DEFAULT_DATA_FILE = "data/shu-baoshan.sample.json";
const USAGE =
  "参数格式错误：请使用 --from 起点 --to 终点 [--metric distance|time] [--algorithm dijkstra|astar] [--compare]";

export function parseCliArgs(argv: string[]): CliArgs {
  const values = new Map<string, string>();
  let compare = false;

  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (key === "--compare") {
      compare = true;
      continue;
    }
    if (!key?.startsWith("--")) {
      throw new Error(USAGE);
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(USAGE);
    }
    values.set(key.slice(2), value);
    index += 1;
  }

  const from = values.get("from");
  const to = values.get("to");
  if (!from || !to) {
    throw new Error("请提供 --from 和 --to");
  }

  const metric = values.get("metric") ?? "distance";
  if (metric !== "distance" && metric !== "time") {
    throw new Error("metric 只能是 distance 或 time");
  }

  const algorithm = values.get("algorithm");
  if (algorithm !== undefined && algorithm !== "dijkstra" && algorithm !== "astar") {
    throw new Error("algorithm 只能是 dijkstra 或 astar");
  }

  const args: CliArgs = {
    dataFile: values.get("data") ?? DEFAULT_DATA_FILE,
    from,
    to,
    metric
  };
  if (algorithm) {
    args.algorithm = algorithm;
  }
  if (compare) {
    args.compare = true;
  }
  return args;
}

export function renderRouteQuery(args: CliArgs): string {
  const campus = loadCampusFile(args.dataFile);
  if (args.compare) {
    return renderComparison(campus, args);
  }

  const algorithm = args.algorithm ?? "dijkstra";
  const { route, stats } = searchRoute(campus, args.from, args.to, args.metric, { algorithm });
  const lines = [formatRouteLine(route), formatTotalLine(args.metric, route.total)];
  if (args.algorithm) {
    lines.push(`算法：${algorithm}，已探索节点：${stats.expandedCount}`);
  }
  return lines.join("\n");
}

function renderComparison(campus: ReturnType<typeof loadCampusFile>, args: CliArgs): string {
  const { dijkstra, astar } = compareAlgorithms(campus, args.from, args.to, args.metric);
  const lines = [
    formatRouteLine(dijkstra.route),
    formatTotalLine(args.metric, dijkstra.route.total),
    "",
    `算法对比（${args.metric}）：`,
    `  Dijkstra 已探索节点：${dijkstra.stats.expandedCount}`,
    `  A*       已探索节点：${astar.stats.expandedCount}`
  ];
  if (dijkstra.route.total !== astar.route.total) {
    lines.push(
      `  ⚠ 两种算法总代价不一致（启发值可能不可采纳）：Dijkstra=${dijkstra.route.total} A*=${astar.route.total}`
    );
  }
  return lines.join("\n");
}

function formatRouteLine(route: RouteResult): string {
  return `路线：${route.path.map((building) => building.name).join(" -> ")}`;
}

function formatTotalLine(metric: RouteMetric, total: number): string {
  const label = metric === "distance" ? "总距离" : "总时间";
  const unit = metric === "distance" ? "米" : "分钟";
  return `${label}：${total} ${unit}`;
}

export function main(argv = process.argv.slice(2)): void {
  try {
    const args = parseCliArgs(argv);
    console.log(renderRouteQuery(args));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`错误：${message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith("cli.ts") || process.argv[1]?.endsWith("cli.js")) {
  main();
}
