import { describe, expect, it } from "vitest";
import { parseCliArgs, renderRouteQuery } from "../src/cli";

describe("renderRouteQuery", () => {
  it("prints a readable distance route with building names", () => {
    const output = renderRouteQuery({
      dataFile: "data/shu-baoshan.sample.json",
      from: "图书馆",
      to: "东区食堂",
      metric: "distance"
    });

    expect(output).toContain("路线：图书馆 -> J楼 -> 东区食堂");
    expect(output).toContain("总距离：410 米");
  });

  it("prints a readable time route", () => {
    const output = renderRouteQuery({
      dataFile: "data/shu-baoshan.sample.json",
      from: "宿舍",
      to: "图书馆",
      metric: "time"
    });

    expect(output).toContain("路线：东区宿舍");
    expect(output).toContain("总时间：");
  });
});

describe("parseCliArgs", () => {
  it("uses the sample data and distance metric by default", () => {
    const args = parseCliArgs(["--from", "图书馆", "--to", "食堂"]);

    expect(args).toEqual({
      dataFile: "data/shu-baoshan.sample.json",
      from: "图书馆",
      to: "食堂",
      metric: "distance"
    });
  });

  it("rejects an invalid metric", () => {
    expect(() =>
      parseCliArgs(["--from", "图书馆", "--to", "食堂", "--metric", "pretty"])
    ).toThrow("metric 只能是 distance 或 time");
  });

  it("requires both from and to", () => {
    expect(() => parseCliArgs(["--from", "图书馆"])).toThrow("请提供 --from 和 --to");
  });

  it("parses the algorithm flag and the standalone --compare flag", () => {
    const args = parseCliArgs([
      "--from",
      "图书馆",
      "--to",
      "东区食堂",
      "--algorithm",
      "astar",
      "--compare"
    ]);

    expect(args.algorithm).toBe("astar");
    expect(args.compare).toBe(true);
  });

  it("rejects an unknown algorithm", () => {
    expect(() =>
      parseCliArgs(["--from", "图书馆", "--to", "食堂", "--algorithm", "bfs"])
    ).toThrow("algorithm 只能是 dijkstra 或 astar");
  });
});

describe("renderRouteQuery with comparison", () => {
  it("prints explored-node counts for both algorithms", () => {
    const output = renderRouteQuery({
      dataFile: "data/shu-baoshan.sample.json",
      from: "图书馆",
      to: "东区食堂",
      metric: "distance",
      compare: true
    });

    expect(output).toContain("路线：图书馆 -> J楼 -> 东区食堂");
    expect(output).toContain("Dijkstra 已探索节点：");
    expect(output).toContain("A*       已探索节点：");
  });
});
