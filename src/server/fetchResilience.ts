import { z } from 'zod';

/**
 * Bounded TTL cache that evicts expired and oldest entries so long-running
 * Node.js / standalone Windows servers never grow memory unboundedly.
 */
export class BoundedTtlCache<V> {
  private readonly store = new Map<string, { time: number; data: V }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number = 400
  ) {}

  get(key: string, now: number = Date.now()): { time: number; data: V } | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (now - entry.time >= this.ttlMs) {
      this.store.delete(key);
      return undefined;
    }
    return entry;
  }

  set(key: string, data: V, now: number = Date.now()): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    }
    this.store.set(key, { time: now, data });
    while (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
  }

  get size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }
}

interface HostQueueState {
  active: number;
  lastStartMs: number;
  waiters: Array<() => void>;
}

const hostStates = new Map<string, HostQueueState>();
const inflightRequests = new Map<string, Promise<string | null>>();

function getHostKey(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return 'unknown';
  }
}

async function acquireHostSlot(host: string, maxConcurrent: number, minSpacingMs: number): Promise<void> {
  let state = hostStates.get(host);
  if (!state) {
    state = { active: 0, lastStartMs: 0, waiters: [] };
    hostStates.set(host, state);
  }

  if (state.active >= maxConcurrent) {
    await new Promise<void>((resolve) => {
      state!.waiters.push(resolve);
    });
  }

  state.active += 1;
  const elapsed = Date.now() - state.lastStartMs;
  if (minSpacingMs > 0 && elapsed < minSpacingMs) {
    await new Promise((resolve) => setTimeout(resolve, minSpacingMs - elapsed));
  }
  state.lastStartMs = Date.now();
}

function releaseHostSlot(host: string): void {
  const state = hostStates.get(host);
  if (!state) return;
  state.active = Math.max(0, state.active - 1);
  const next = state.waiters.shift();
  if (next) next();
}

/**
 * Deduplicates simultaneous identical URL requests and applies polite per-host
 * concurrency limiting to reduce IP-ban risk on upstream football feeds.
 */
export async function runResilientFetch(
  url: string,
  fetcher: () => Promise<string | null>,
  options: { maxConcurrentPerHost?: number; minSpacingMs?: number } = {}
): Promise<string | null> {
  const existing = inflightRequests.get(url);
  if (existing) return existing;

  const host = getHostKey(url);
  const maxConcurrent = options.maxConcurrentPerHost ?? 6;
  const minSpacingMs = options.minSpacingMs ?? 20;

  const promise = (async () => {
    await acquireHostSlot(host, maxConcurrent, minSpacingMs);
    try {
      return await fetcher();
    } finally {
      releaseHostSlot(host);
      inflightRequests.delete(url);
    }
  })();

  inflightRequests.set(url, promise);
  return promise;
}

/**
 * Strict runtime validation schemas for server API boundaries.
 */
export const matchDetailsRequestSchema = z
  .object({
    id: z.string().min(1).max(160),
    homeTeam: z.string().min(1).max(160),
    awayTeam: z.string().min(1).max(160),
    status: z.enum(['upcoming', 'live', 'finished']).optional(),
    sourceType: z.string().optional(),
    startTime: z.string().optional(),
    tournament: z.string().optional(),
    homeScore: z.number().int().min(0).max(50).optional(),
    awayScore: z.number().int().min(0).max(50).optional(),
    halfTimeScore: z.string().max(20).optional()
  })
  .passthrough();

export const telegramSendRequestSchema = z.object({
  token: z.string().min(10).max(200),
  chatId: z.union([z.string().min(1).max(100), z.number()]).transform((v) => String(v)),
  text: z.string().min(1).max(4096)
});
