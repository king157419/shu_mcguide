import { describe, expect, it } from "vitest";
import { loadCampusFile } from "../src/campus-data";
import {
  createBuildingCatalogPrompt,
  parseNavigationIntentWithOpenAI,
  type ChatCompletionClient
} from "../src/ai/llm";

const campus = loadCampusFile("data/shu-baoshan.sample.json");

function mockClient(content: string): ChatCompletionClient {
  return {
    chat: {
      completions: {
        create: async () => ({
          choices: [{ message: { content } }]
        })
      }
    }
  };
}

describe("createBuildingCatalogPrompt", () => {
  it("lists building ids, names, and aliases for the model", () => {
    const prompt = createBuildingCatalogPrompt(campus);

    expect(prompt).toContain("library: 图书馆");
    expect(prompt).toContain("east-canteen: 东区食堂");
    expect(prompt).toContain("aliases=");
  });
});

describe("parseNavigationIntentWithOpenAI", () => {
  it("parses and validates a JSON route intent returned by the model", async () => {
    const intent = await parseNavigationIntentWithOpenAI(
      "我要去吃饭，从图书馆出发，走快一点",
      campus,
      mockClient('{"from":"library","to":"east-canteen","metric":"time"}')
    );

    expect(intent).toEqual({
      from: "library",
      to: "east-canteen",
      metric: "time"
    });
  });

  it("extracts JSON even when the model wraps it in prose", async () => {
    const intent = await parseNavigationIntentWithOpenAI(
      "从南门去湖边",
      campus,
      mockClient('可以。{"from":"south-gate","to":"lake","metric":"distance"}')
    );

    expect(intent?.from).toBe("south-gate");
    expect(intent?.to).toBe("lake");
  });

  it("rejects unknown building ids instead of trusting the model", async () => {
    await expect(
      parseNavigationIntentWithOpenAI(
        "从图书馆去不存在的地方",
        campus,
        mockClient('{"from":"library","to":"ghost","metric":"distance"}')
      )
    ).rejects.toThrow("LLM 返回了未知建筑编号：ghost");
  });

  it("rejects invalid metrics", async () => {
    await expect(
      parseNavigationIntentWithOpenAI(
        "从图书馆去食堂",
        campus,
        mockClient('{"from":"library","to":"east-canteen","metric":"scenic"}')
      )
    ).rejects.toThrow("LLM 返回了非法路线指标：scenic");
  });
});
