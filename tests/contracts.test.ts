import { describe, expect, it } from "vitest";
import {
  MovementFailure,
  createCommandContext,
  type GuideCommand
} from "../src/application/contracts";

describe("application contracts", () => {
  it("creates command contexts with stable caller metadata", () => {
    const context = createCommandContext("http", {
      commandId: "cmd-123",
      requestedBy: "presenter",
      timestamp: 1234
    });

    expect(context).toEqual({
      commandId: "cmd-123",
      source: "http",
      requestedBy: "presenter",
      timestamp: 1234
    });
  });

  it("creates unique command ids when the caller does not provide one", () => {
    expect(createCommandContext("system").commandId).not.toBe(createCommandContext("system").commandId);
  });

  it("defines route-only navigate separately from moving guide", () => {
    const navigate: GuideCommand = {
      type: "navigate",
      from: "library",
      to: "canteen",
      metric: "distance"
    };
    const guide: GuideCommand = { ...navigate, type: "guide" };

    expect(navigate.type).toBe("navigate");
    expect(guide.type).toBe("guide");
  });

  it("classifies movement failures without relying on message text", () => {
    const failure = new MovementFailure("retryable", "Pathfinder timed out");

    expect(failure.kind).toBe("retryable");
    expect(failure.message).toBe("Pathfinder timed out");
  });
});
