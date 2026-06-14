import { describe, expect, it } from "vitest";
import { createCommandContext, MovementFailure } from "../src/application/contracts";
import { GuideEventBus } from "../src/application/events";
import { GuideRuntime } from "../src/application/guide-runtime";
import { StaticCampusRepository } from "../src/ports/campus-repository";
import type { CampusRepository } from "../src/ports/campus-repository";
import type { LocatedPosition, MovementOptions, MovementPort } from "../src/ports/movement";
import type { CampusGraph } from "../src/index";
import type { Waypoint } from "../src/minecraft/waypoints";

const campus: CampusGraph = {
  buildings: [
    { id: "library", name: "Library", mc: { x: 0, y: 64, z: 0 } },
    { id: "corner", name: "Corner", mc: { x: 50, y: 64, z: 0 } },
    { id: "canteen", name: "Canteen", mc: { x: 100, y: 64, z: 50 } }
  ],
  roads: [
    {
      from: "library",
      to: "corner",
      distance: 50,
      time: 1,
      path: [{ x: 25, y: 64, z: 0 }]
    },
    { from: "corner", to: "canteen", distance: 70, time: 2 }
  ]
};

class FakeMovement implements MovementPort {
  readonly calls: Waypoint[][] = [];
  stopCalls = 0;
  failures: MovementFailure[] = [];
  followFailures: MovementFailure[] = [];
  followCalls = 0;
  onNavigate?: (waypoints: Waypoint[], options: MovementOptions) => Promise<void>;

  connectivity() {
    return "connected" as const;
  }

  async currentPosition(): Promise<LocatedPosition> {
    return { x: 1, y: 64, z: 1, dimension: "overworld" };
  }

  async playerPosition(): Promise<LocatedPosition> {
    return { x: 1, y: 64, z: 1, dimension: "overworld" };
  }

  async navigateWaypoints(waypoints: Waypoint[], options: MovementOptions): Promise<void> {
    this.calls.push(waypoints);
    if (this.onNavigate) {
      return this.onNavigate(waypoints, options);
    }
    const failure = this.failures.shift();
    if (failure) {
      throw failure;
    }
  }

  async followPlayer(): Promise<void> {
    this.followCalls += 1;
    const failure = this.followFailures.shift();
    if (failure) {
      throw failure;
    }
  }

  async stop(): Promise<void> {
    this.stopCalls += 1;
  }
}

function createRuntime(movement?: MovementPort, events = new GuideEventBus()): GuideRuntime {
  return new GuideRuntime({
    repository: new StaticCampusRepository(campus),
    movement,
    events,
    retryDelaysMs: [0, 0]
  });
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("Condition was not reached");
}

describe("GuideRuntime", () => {
  it("previews a route in control-only mode without mutating runtime state", async () => {
    const runtime = createRuntime();

    const result = await runtime.execute(
      { type: "navigate", from: "library", to: "canteen", metric: "distance" },
      createCommandContext("http", { commandId: "preview" })
    );

    expect(result.ok).toBe(true);
    expect(result.state.mode).toBe("idle");
    expect(result.route?.path.map((building) => building.id)).toEqual(["library", "corner", "canteen"]);
    expect(runtime.status()).toMatchObject({ mode: "idle", connectivity: "control-only" });
  });

  it("rejects moving commands cleanly in control-only mode", async () => {
    const runtime = createRuntime();

    const result = await runtime.execute(
      { type: "guide", from: "library", to: "canteen", metric: "distance" },
      createCommandContext("http", { commandId: "guide" })
    );

    expect(result).toMatchObject({ ok: false, errorCode: "movement_unavailable" });
    expect(runtime.status()).toMatchObject({ mode: "idle", connectivity: "control-only" });
  });

  it("passes the exact ordered Dijkstra waypoints to movement", async () => {
    const movement = new FakeMovement();
    const runtime = createRuntime(movement);

    const result = await runtime.execute(
      { type: "guide", from: "library", to: "canteen", metric: "distance" },
      createCommandContext("chat", { commandId: "guide" })
    );

    expect(result.ok).toBe(true);
    expect(result.state.mode).toBe("idle");
    expect(movement.calls.flat().map((waypoint) => waypoint.id)).toEqual([
      "library",
      "library->corner#1",
      "corner",
      "canteen"
    ]);
    expect(runtime.status().mode).toBe("idle");
  });

  it("retries retryable movement failures and emits recovery events", async () => {
    const movement = new FakeMovement();
    movement.failures.push(
      new MovementFailure("retryable", "blocked once"),
      new MovementFailure("retryable", "blocked twice")
    );
    const events = new GuideEventBus();
    const runtime = createRuntime(movement, events);

    const result = await runtime.execute(
      { type: "guide", from: "library", to: "corner", metric: "distance" },
      createCommandContext("chat", { commandId: "retry-guide" })
    );

    expect(result.ok).toBe(true);
    expect(events.list().filter((event) => event.type === "movement_retry")).toHaveLength(2);
  });

  it("waits for the previous operation and movement stop before replacement movement starts", async () => {
    const movement = new FakeMovement();
    let resolveFirst: (() => void) | undefined;
    let resolveStop: (() => void) | undefined;
    let navigationCall = 0;
    movement.onNavigate = async (_waypoints, options) => {
      navigationCall += 1;
      if (navigationCall === 1) {
        await new Promise<void>((resolve) => {
          resolveFirst = resolve;
          options.signal.addEventListener("abort", () => undefined);
        });
      }
    };
    movement.stop = async () => {
      movement.stopCalls += 1;
      await new Promise<void>((resolve) => {
        resolveStop = resolve;
      });
    };
    const runtime = createRuntime(movement);

    const first = runtime.execute(
      { type: "guide", from: "library", to: "corner", metric: "distance" },
      createCommandContext("chat", { commandId: "first" })
    );
    await waitFor(() => navigationCall === 1);
    const second = runtime.execute(
      { type: "guide", from: "corner", to: "canteen", metric: "distance" },
      createCommandContext("http", { commandId: "second" })
    );
    await waitFor(() => movement.stopCalls === 1);

    expect(navigationCall).toBe(1);
    resolveStop?.();
    await Promise.resolve();
    expect(navigationCall).toBe(1);
    resolveFirst?.();
    await first;
    await second;
    expect(navigationCall).toBeGreaterThan(1);
  });

  it("infers a missing origin from the movement position", async () => {
    const movement = new FakeMovement();
    const runtime = createRuntime(movement);

    const result = await runtime.execute(
      { type: "navigate", to: "canteen", metric: "distance" },
      createCommandContext("voice")
    );

    expect(result.route?.path[0].id).toBe("library");
  });

  it("uses one immutable campus snapshot throughout a command", async () => {
    let snapshots = 0;
    const repository: CampusRepository = {
      snapshot() {
        snapshots += 1;
        return structuredClone(campus);
      }
    };
    const runtime = new GuideRuntime({ repository });

    const result = await runtime.execute(
      { type: "navigate", from: "library", to: "canteen", metric: "distance" },
      createCommandContext("http")
    );

    expect(result.ok).toBe(true);
    expect(snapshots).toBe(1);
  });

  it("rejects nearest-building inference across Minecraft dimensions", async () => {
    const movement = new FakeMovement();
    movement.currentPosition = async () => ({ x: 1, y: 64, z: 1, dimension: "the_nether" });
    const runtime = createRuntime(movement);

    const result = await runtime.execute(
      { type: "navigate", to: "canteen", metric: "distance" },
      createCommandContext("voice")
    );

    expect(result).toMatchObject({ ok: false, errorCode: "command_failed" });
    expect(result.message).toContain("dimension");
  });

  it("retries a disappearing follow target and records exhaustion", async () => {
    const movement = new FakeMovement();
    movement.followFailures.push(
      new MovementFailure("retryable", "target disappeared"),
      new MovementFailure("retryable", "target disappeared"),
      new MovementFailure("retryable", "target disappeared")
    );
    const runtime = createRuntime(movement);

    const result = await runtime.execute(
      { type: "follow", player: "Steve" },
      createCommandContext("chat", { commandId: "follow" })
    );

    expect(result.ok).toBe(false);
    expect(movement.followCalls).toBe(3);
    expect(runtime.status()).toMatchObject({ mode: "idle", lastError: "target disappeared" });
  });

  it("runs data-driven tours one Dijkstra segment at a time", async () => {
    const movement = new FakeMovement();
    const events = new GuideEventBus();
    const runtime = new GuideRuntime({
      repository: new StaticCampusRepository(campus),
      movement,
      events,
      retryDelaysMs: [0, 0],
      tours: [
        {
          id: "highlights",
          name: "Highlights",
          stops: ["library", "corner", "canteen"],
          metric: "distance",
          announcements: { corner: "This is the corner" }
        }
      ]
    });

    const result = await runtime.execute(
      { type: "tour", tourId: "highlights" },
      createCommandContext("http", { commandId: "tour" })
    );

    expect(result.ok).toBe(true);
    expect(events.list().filter((event) => event.type === "route_decision")).toHaveLength(2);
    expect(events.list().filter((event) => event.type === "tour_stop")).toHaveLength(2);
    expect(runtime.status().mode).toBe("idle");
    expect(runtime.listTours()).toEqual([
      {
        id: "highlights",
        name: "Highlights",
        stops: ["library", "corner", "canteen"],
        metric: "distance",
        announcements: { corner: "This is the corner" }
      }
    ]);
  });

  it("rejects tours with duplicate consecutive stops", () => {
    expect(
      () =>
        new GuideRuntime({
          repository: new StaticCampusRepository(campus),
          movement: new FakeMovement(),
          tours: [
            {
              id: "bad",
              name: "Bad",
              stops: ["library", "library"],
              metric: "distance"
            }
          ]
        })
    ).toThrow("duplicate consecutive stop");
  });

  it("trims building endpoints when configured so the bot only walks road segments", async () => {
    const movement = new FakeMovement();
    const events = new GuideEventBus();
    const runtime = new GuideRuntime({
      repository: new StaticCampusRepository(campus),
      movement,
      events,
      retryDelaysMs: [0, 0],
      trimBuildingEndpoints: true
    });

    const result = await runtime.execute(
      { type: "guide", from: "library", to: "canteen", metric: "distance" },
      createCommandContext("chat", { commandId: "guide" })
    );

    expect(result.ok).toBe(true);
    expect(movement.calls.flat().map((waypoint) => waypoint.id)).toEqual([
      "library->corner#1",
      "corner"
    ]);
    // 预览/事件仍发布完整路线（含起终点建筑）。
    const decision = events.list().find((event) => event.type === "route_decision");
    expect((decision?.data as { waypoints: Waypoint[] }).waypoints.map((w) => w.id)).toEqual([
      "library",
      "library->corner#1",
      "corner",
      "canteen"
    ]);
  });

  it("makes stop idempotent while idle", async () => {
    const movement = new FakeMovement();
    const runtime = createRuntime(movement);

    await runtime.execute({ type: "stop" }, createCommandContext("http"));
    await runtime.execute({ type: "stop" }, createCommandContext("http"));

    expect(movement.stopCalls).toBe(0);
    expect(runtime.status().mode).toBe("idle");
  });
});
