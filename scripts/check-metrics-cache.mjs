import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const { metricsRequest } = load("lib/metrics/cache.ts")
const { metricsPeriod } = load("lib/metrics/clinical.ts")
const { readView, peekView, VIEW_CACHE_TTL } = load("lib/view-cache.ts")
const now = new Date("2026-09-24T12:00:00Z")
const month = metricsPeriod(new URLSearchParams(), now)
const custom = metricsPeriod(
  new URLSearchParams("period=custom&start=2026-09-01&through=2026-09-30"),
  now,
)
const cache = new Map(),
  signal = new AbortController().signal
let requests = 0
const fetchBlock = (request) =>
  readView(cache, request.key, async () => ({ request: ++requests }), signal)
const triage = metricsRequest("triage", month, "confirmado")
assert.deepEqual(triage, metricsRequest("triage", custom, "provisional"))
await fetchBlock(triage)
await fetchBlock(metricsRequest("triage", custom, "provisional"))
assert.equal(requests, 1, "unrelated diagnostic filters and equivalent periods reuse data")
const confirmed = metricsRequest("diagnosticos", month, "confirmado")
const provisional = metricsRequest("diagnosticos", month, "provisional")
assert.notEqual(confirmed.key, provisional.key)
await fetchBlock(confirmed)
await fetchBlock(provisional)
await fetchBlock(confirmed)
assert.equal(requests, 3, "each diagnostic state is fetched once")
const previous = metricsRequest(
  "triage",
  metricsPeriod(new URLSearchParams("period=previous"), now),
  "confirmado",
)
await fetchBlock(previous)
await fetchBlock(triage)
assert.equal(requests, 4, "returning to a cached period does not refetch")
cache.get(triage.key).updatedAt = Date.now() - VIEW_CACHE_TTL - 1
assert(peekView(cache, triage.key), "stale data remains available while revalidating")
await fetchBlock(triage)
assert.equal(requests, 5, "expired entries revalidate")
for (const entry of cache.values()) entry.updatedAt = 0 // Same invalidation as ListMemoryProvider.
await fetchBlock(triage)
assert.equal(requests, 6, "clinical edits invalidate cached metrics")
cache.delete(triage.key)
await fetchBlock(triage)
assert.equal(requests, 7, "explicit retry reloads the block")
const failedKey = "failed"
await assert.rejects(
  readView(
    cache,
    failedKey,
    async () => {
      throw Error("offline")
    },
    signal,
  ),
)
assert.equal(peekView(cache, failedKey), undefined)
const aborted = new AbortController()
aborted.abort()
await readView(cache, "aborted", async () => ({}), aborted.signal)
assert.equal(peekView(cache, "aborted"), undefined)
assert.equal(
  peekView(new Map(), confirmed.key),
  undefined,
  "another authenticated layout has no cached data",
)
assert.notEqual(
  metricsRequest(
    "triage",
    metricsPeriod(new URLSearchParams(), new Date("2026-10-01T04:00:00Z")),
    "confirmado",
  ).key,
  triage.key,
)
console.log(
  "OK: canonical ranges, block/state isolation, period reuse, TTL, invalidation, retry, errors, abort, session isolation and month rollover",
)
