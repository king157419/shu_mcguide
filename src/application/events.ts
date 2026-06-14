import type { CommandContext } from "./contracts";

export type GuideEvent = {
  sequence: number;
  timestamp: number;
  type: string;
  message: string;
  commandId?: string;
  source?: CommandContext["source"];
  data?: unknown;
};

export type GuideEventInput = Omit<GuideEvent, "sequence" | "timestamp"> & {
  timestamp?: number;
};

export class GuideEventBus {
  private readonly retained: GuideEvent[] = [];
  private readonly subscribers = new Set<(event: GuideEvent) => void>();
  private sequence = 0;
  private readonly now: () => number;
  private readonly retention: number;

  constructor(options: { now?: () => number; retention?: number } = {}) {
    this.now = options.now ?? Date.now;
    this.retention = options.retention ?? 200;
  }

  publish(input: GuideEventInput): GuideEvent {
    const event: GuideEvent = {
      ...input,
      sequence: ++this.sequence,
      timestamp: input.timestamp ?? this.now()
    };
    this.retained.push(event);
    if (this.retained.length > this.retention) {
      this.retained.splice(0, this.retained.length - this.retention);
    }
    for (const subscriber of this.subscribers) {
      subscriber(event);
    }
    return event;
  }

  list(afterSequence = 0): GuideEvent[] {
    return this.retained.filter((event) => event.sequence > afterSequence).map((event) => structuredClone(event));
  }

  subscribe(subscriber: (event: GuideEvent) => void): () => void {
    this.subscribers.add(subscriber);
    return () => this.subscribers.delete(subscriber);
  }
}
