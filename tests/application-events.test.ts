import { describe, expect, it } from "vitest";
import { GuideEventBus } from "../src/application/events";

describe("GuideEventBus", () => {
  it("assigns monotonic sequence ids and retains the latest 200 events", () => {
    const events = new GuideEventBus({ now: () => 123 });

    for (let index = 0; index < 205; index += 1) {
      events.publish({ type: "test", message: `event-${index}` });
    }

    const retained = events.list();
    expect(retained).toHaveLength(200);
    expect(retained[0].sequence).toBe(6);
    expect(retained.at(-1)?.sequence).toBe(205);
    expect(retained.every((event) => event.timestamp === 123)).toBe(true);
  });

  it("replays only events after the supplied sequence cursor", () => {
    const events = new GuideEventBus();
    events.publish({ type: "one", message: "One" });
    events.publish({ type: "two", message: "Two" });
    events.publish({ type: "three", message: "Three" });

    expect(events.list(1).map((event) => event.type)).toEqual(["two", "three"]);
  });

  it("notifies subscribers and supports unsubscribe", () => {
    const events = new GuideEventBus();
    const seen: string[] = [];
    const unsubscribe = events.subscribe((event) => seen.push(event.type));

    events.publish({ type: "one", message: "One" });
    unsubscribe();
    events.publish({ type: "two", message: "Two" });

    expect(seen).toEqual(["one"]);
  });
});
