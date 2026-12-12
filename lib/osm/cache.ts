/**
 * Short memory for OpenStreetMap searches, kept in this server process.
 * The same typed query is not sent again until it expires. A restart
 * clears it, which is fine: the next search fills it again.
 */

type Entry = {
  value: unknown;
  expiresAt: number;
};

const store = new Map<string, Entry>();
const MAX_ENTRIES = 400;

export const SUGGEST_CACHE_MS = 60 * 60 * 1000;
export const LOOKUP_CACHE_MS = 24 * 60 * 60 * 1000;

export async function remember<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expiresAt > now) return hit.value as T;

  const value = await load();
  store.set(key, { value, expiresAt: now + ttlMs });
  if (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest) store.delete(oldest);
  }
  return value;
}
