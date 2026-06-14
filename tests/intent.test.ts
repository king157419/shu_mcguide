import { describe, expect, it } from "vitest";
import { loadCampusFile } from "../src/campus-data";
import { parseNavigationIntent } from "../src/ai/intent";

const campus = loadCampusFile("data/shu-baoshan.sample.json");

describe("parseNavigationIntent", () => {
  it("extracts a default distance route from natural Chinese text", () => {
    expect(parseNavigationIntent("从图书馆去东区食堂", campus)).toEqual({
      from: "library",
      to: "east-canteen",
      metric: "distance"
    });
  });

  it("extracts fastest route intent from conversational Chinese", () => {
    expect(parseNavigationIntent("带我从宿舍到行政楼，走最快路线", campus)).toEqual({
      from: "east-dorm",
      to: "admin",
      metric: "time"
    });
  });

  it("prefers the longest matching building alias", () => {
    expect(parseNavigationIntent("从图书馆到东区食堂", campus)?.to).toBe("east-canteen");
  });

  it("returns undefined when the sentence does not contain two known buildings", () => {
    expect(parseNavigationIntent("今天天气不错", campus)).toBeUndefined();
  });
});
