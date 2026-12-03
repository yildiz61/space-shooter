/** Minimal strongly-typed event emitter (no Phaser dependency, so it is unit-testable). */
export type Listener<P> = (payload: P) => void;

export class TypedEmitter<E extends { [K in keyof E]: unknown }> {
  private map = new Map<keyof E, Set<Listener<never>>>();

  on<K extends keyof E>(event: K, fn: Listener<E[K]>): () => void {
    let set = this.map.get(event);
    if (!set) this.map.set(event, (set = new Set()));
    set.add(fn as Listener<never>);
    return () => this.off(event, fn);
  }

  once<K extends keyof E>(event: K, fn: Listener<E[K]>): () => void {
    const wrap: Listener<E[K]> = (p) => {
      this.off(event, wrap);
      fn(p);
    };
    return this.on(event, wrap);
  }

  off<K extends keyof E>(event: K, fn: Listener<E[K]>): void {
    this.map.get(event)?.delete(fn as Listener<never>);
  }

  emit<K extends keyof E>(event: K, payload: E[K]): void {
    const set = this.map.get(event);
    if (!set) return;
    for (const fn of [...set]) (fn as Listener<E[K]>)(payload);
  }

  clear(): void {
    this.map.clear();
  }
}
