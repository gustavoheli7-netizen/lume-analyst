// Cache em memória (por processo) com TTL. Usado para não recalcular funções
// pesadas (dashboard, referência) a cada request. Não usa Redis nem arquivo.

class TTLCache<T> {
  private store = new Map<string, { value: T; exp: number }>();

  get(key: string): T | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (Date.now() > hit.exp) {
      this.store.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: T, ttlMs: number): void {
    this.store.set(key, { value, exp: Date.now() + ttlMs });
  }

  /** Apaga tudo (sem argumento) ou só as chaves com o prefixo dado. */
  invalidate(pattern?: string): void {
    if (!pattern) {
      this.store.clear();
      return;
    }
    for (const key of this.store.keys()) {
      if (key.startsWith(pattern)) this.store.delete(key);
    }
  }

  /** Helper: retorna do cache ou calcula, guarda e devolve.
   *  Genérico por chamada (<R>) para preservar o tipo concreto de cada função. */
  getOrSet<R extends T>(key: string, ttlMs: number, compute: () => R): R {
    const cached = this.get(key) as R | undefined;
    if (cached !== undefined) return cached;
    const value = compute();
    this.set(key, value, ttlMs);
    return value;
  }
}

export const queryCache = new TTLCache<unknown>();

/** TTL padrão das funções de referência/dashboard. */
export const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 min
