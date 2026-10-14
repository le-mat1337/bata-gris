// Next may reconstruct request.url with its internal hostname. The browser's
// Origin is compared to the original HTTP Host and proxy protocol instead.
export function careRequestOriginAllowed(url: string, headers: Headers): boolean {
  const site = headers.get("sec-fetch-site")
  if (site && site !== "same-origin" && site !== "none") return false
  const origin = headers.get("origin")
  if (!origin) return true
  const target = new URL(url)
  const host = headers.get("host") ?? target.host
  const protocol =
    headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? target.protocol.slice(0, -1)
  return ["http", "https"].includes(protocol) && origin === `${protocol}://${host}`
}
