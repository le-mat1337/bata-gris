/** Bounded, memory-only cache owned by the authenticated layout. */
export type ViewCache = Map<string, { data: unknown; updatedAt: number }>
export const VIEW_CACHE_TTL = 5 * 60 * 1000
export function peekView<T>(cache: ViewCache, key: string): T | undefined {
  return cache.get(key)?.data as T | undefined
}
export function storeView<T>(cache: ViewCache, key: string, data: T) {
  cache.delete(key)
  cache.set(key, { data, updatedAt: Date.now() })
  while (cache.size > 40) cache.delete(cache.keys().next().value!)
}
export async function readView<T>(
  cache: ViewCache,
  key: string,
  load: () => Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  const entry = cache.get(key)
  if (entry && Date.now() - entry.updatedAt < VIEW_CACHE_TTL) return entry.data as T
  const data = await load()
  if (!signal.aborted) storeView(cache, key, data)
  return data
}
