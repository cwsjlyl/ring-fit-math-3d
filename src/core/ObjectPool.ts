export interface PoolConfig<T> {
  create: () => T;
  onAcquire?: (item: T) => void;
  onRelease?: (item: T) => void;
  onDispose?: (item: T) => void;
  initialSize?: number;
}

/**
 * Generic ObjectPool to reuse 3D meshes (obstacles, coins, gates, particles)
 * and avoid garbage-collection spikes during 60FPS WebGL gameplay.
 */
export class ObjectPool<T> {
  private readonly available: T[] = [];
  private readonly activeSet: Set<T> = new Set();
  private readonly config: PoolConfig<T>;

  constructor(config: PoolConfig<T>) {
    this.config = config;
    const initial = config.initialSize ?? 0;
    for (let i = 0; i < initial; i++) {
      const item = this.config.create();
      this.config.onRelease?.(item);
      this.available.push(item);
    }
  }

  public acquire(): T {
    const item = this.available.length > 0 ? this.available.pop()! : this.config.create();
    this.activeSet.add(item);
    this.config.onAcquire?.(item);
    return item;
  }

  public release(item: T): void {
    if (!this.activeSet.delete(item)) {
      return;
    }
    this.config.onRelease?.(item);
    this.available.push(item);
  }

  public releaseAll(): void {
    for (const item of Array.from(this.activeSet)) {
      this.release(item);
    }
  }

  public forEachActive(cb: (item: T) => void): void {
    for (const item of Array.from(this.activeSet)) {
      cb(item);
    }
  }

  public get activeCount(): number {
    return this.activeSet.size;
  }

  public get activeItems(): ReadonlySet<T> {
    return this.activeSet;
  }

  public dispose(): void {
    for (const item of this.activeSet) {
      this.config.onDispose?.(item);
    }
    for (const item of this.available) {
      this.config.onDispose?.(item);
    }
    this.activeSet.clear();
    this.available.length = 0;
  }
}
