import { z } from "zod"
import { terminologySchema } from "@/lib/schemas/medical-result"
export type Terminology = z.infer<typeof terminologySchema>
const release = "2026-01",
  base = `https://id.who.int/icd/release/11/${release}/mms/`
/** Server caller supplies credentials; transport injection is only used by fixtures. */
export async function verifyICD11(
  code: string,
  credentials: { clientId: string; clientSecret: string },
  transport: typeof fetch = fetch,
): Promise<Terminology> {
  const fallback: Terminology = {
    sistema: "CIE-11-MMS",
    codigo: code,
    descripcion: "",
    version: release,
    entidad: null,
    estado: "no_verificado",
  }
  if (!/^[A-Z0-9]+(?:\.[A-Z0-9]+)?$/.test(code) || !credentials.clientId || !credentials.clientSecret)
    return fallback
  try {
    const tokenResponse = await transport("https://icdaccessmanagement.who.int/connect/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: credentials.clientId,
        client_secret: credentials.clientSecret,
        scope: "icdapi_access",
        grant_type: "client_credentials",
      }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    })
    if (!tokenResponse.ok) return fallback
    const token = z.object({ access_token: z.string().min(1) }).parse(await tokenResponse.json()).access_token
    const options = {
      headers: {
        Authorization: `Bearer ${token}`,
        "API-Version": "v2",
        "Accept-Language": "es",
        Accept: "application/json",
      },
      cache: "no-store" as const,
      redirect: "error" as const,
      signal: AbortSignal.timeout(10000),
    }
    const lookup = await transport(base + "codeinfo/" + encodeURIComponent(code), options)
    if (lookup.status === 404) return { ...fallback, estado: "invalido" }
    if (!lookup.ok) return fallback
    const info = z
      .object({ code: z.string(), stemCode: z.string(), stemId: z.string() })
      .parse(await lookup.json())
    if (info.code !== code || info.stemCode !== code) return fallback
    const uri = new URL(info.stemId)
    if (
      uri.hostname !== "id.who.int" ||
      !uri.pathname.startsWith(`/icd/release/11/${release}/mms/`) ||
      uri.search ||
      uri.hash ||
      uri.port ||
      uri.username ||
      uri.password
    )
      return fallback
    uri.protocol = "https:"
    const entityResponse = await transport(uri.toString(), { ...options, signal: AbortSignal.timeout(10000) })
    if (!entityResponse.ok) return fallback
    const entity = z
      .object({
        code: z.string(),
        title: z.object({ "@value": z.string().min(1), "@language": z.literal("es") }),
      })
      .parse(await entityResponse.json())
    if (entity.code !== code) return fallback
    return terminologySchema.parse({
      ...fallback,
      descripcion: entity.title["@value"],
      entidad: info.stemId,
      estado: "verificado",
    })
  } catch {
    return fallback
  }
}
