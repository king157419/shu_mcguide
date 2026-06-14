/**
 * 二叉最小堆（优先队列）。
 *
 * 课程设计核心数据结构之一：A* 与 Dijkstra 每一步都要取出“当前代价最小”的节点。
 * 朴素实现用线性扫描，单次取最小是 O(V)，整体 O(V^2)；改用二叉堆后单次 push/pop 是
 * O(log n)，整体降到 O((V + E) log V)。这里用惰性删除（不做 decrease-key，重复入堆，
 * 弹出时跳过已确定的节点），实现简单且对稀疏图足够高效。
 */
export class MinHeap<T> {
  private readonly items: T[] = [];

  /** `compare(a, b) < 0` 表示 a 的优先级更高（更先弹出）。 */
  constructor(private readonly compare: (a: T, b: T) => number) {}

  get size(): number {
    return this.items.length;
  }

  isEmpty(): boolean {
    return this.items.length === 0;
  }

  peek(): T | undefined {
    return this.items[0];
  }

  push(item: T): void {
    this.items.push(item);
    this.bubbleUp(this.items.length - 1);
  }

  pop(): T | undefined {
    const { items } = this;
    if (items.length === 0) {
      return undefined;
    }
    const top = items[0];
    const last = items.pop() as T;
    if (items.length > 0) {
      items[0] = last;
      this.bubbleDown(0);
    }
    return top;
  }

  private bubbleUp(index: number): void {
    const { items } = this;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.compare(items[index], items[parent]) >= 0) {
        break;
      }
      [items[index], items[parent]] = [items[parent], items[index]];
      index = parent;
    }
  }

  private bubbleDown(index: number): void {
    const { items } = this;
    const length = items.length;
    for (;;) {
      const left = index * 2 + 1;
      const right = left + 1;
      let smallest = index;
      if (left < length && this.compare(items[left], items[smallest]) < 0) {
        smallest = left;
      }
      if (right < length && this.compare(items[right], items[smallest]) < 0) {
        smallest = right;
      }
      if (smallest === index) {
        break;
      }
      [items[index], items[smallest]] = [items[smallest], items[index]];
      index = smallest;
    }
  }
}
