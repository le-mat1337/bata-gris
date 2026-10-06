// Standard short-context USD/1M tokens, verified 2026-10-05.
// Cache writes are a subset of input tokens; reasoning is a subset of output tokens.
const prices = {
  "gpt-5.4-mini": { input: .75, cached: .075, write: .75, output: 4.5 },
  "gpt-6.1-sol": { input: 2, cached: .1, write: 2.5, output: 10 },
}
export function estimatedCost(body, model) {
  const usage = body?.usage
  if (!usage) return null
  const price = prices[model]
  if (!price || usage.input_tokens > 272000) throw Error("unsupported_evaluation_pricing")
  const cached = usage.input_tokens_details?.cached_tokens ?? 0
  const writes = usage.input_tokens_details?.cache_write_tokens ?? 0
  const uncached = usage.input_tokens - cached - writes
  if (uncached < 0) throw Error("invalid_evaluation_usage")
  const searches = (body.output ?? []).filter(item => item.type === "web_search_call").length
  return {
    usd: (uncached * price.input + cached * price.cached + writes * price.write + usage.output_tokens * price.output) / 1e6 + searches * .01,
    webSearchCalls: searches, cacheWriteTokens: writes,
    cacheWritesReported: usage.input_tokens_details?.cache_write_tokens !== undefined,
    pricingVersion: "standard-2026-10-05.v2",
  }
}
