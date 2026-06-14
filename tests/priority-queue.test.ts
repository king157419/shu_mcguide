import { describe, expect, it } from "vitest";
import { MinHeap } from "../src/priority-queue";

describe("MinHeap", () => {
  it("pops items in ascending priority order", () => {
    const heap = new MinHeap<number>((left, right) => left - right);
    for (const value of [5, 3, 8, 1, 9, 2, 7]) {
      heap.push(value);
    }

    const popped: number[] = [];
    while (!heap.isEmpty()) {
      popped.push(heap.pop() as number);
    }

    expect(popped).toEqual([1, 2, 3, 5, 7, 8, 9]);
  });

  it("matches a sorted array on randomized input", () => {
    const heap = new MinHeap<number>((left, right) => left - right);
    const input = Array.from({ length: 200 }, () => Math.floor(Math.random() * 1000));
    for (const value of input) {
      heap.push(value);
    }

    const popped: number[] = [];
    while (!heap.isEmpty()) {
      popped.push(heap.pop() as number);
    }

    expect(popped).toEqual([...input].sort((left, right) => left - right));
  });

  it("honors a custom comparator and exposes peek/size", () => {
    const heap = new MinHeap<{ id: string; cost: number }>((left, right) => left.cost - right.cost);
    heap.push({ id: "a", cost: 4 });
    heap.push({ id: "b", cost: 1 });
    heap.push({ id: "c", cost: 3 });

    expect(heap.size).toBe(3);
    expect(heap.peek()?.id).toBe("b");
    expect(heap.pop()?.id).toBe("b");
    expect(heap.size).toBe(2);
  });

  it("returns undefined when empty", () => {
    const heap = new MinHeap<number>((left, right) => left - right);

    expect(heap.isEmpty()).toBe(true);
    expect(heap.peek()).toBeUndefined();
    expect(heap.pop()).toBeUndefined();
  });
});
