"use client"
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { useLocale, useTranslations } from "next-intl"
import { careVariantOf, careVariantSchema, effectiveCareLocale, type CareLocale, type CareVariant } from "@/lib/care/assistance"
import { stopCareAudio } from "./care-audio"
import { systemPromptActive } from "./system-prompt"
type Capabilities = { variant: CareVariant; now: string; enabled: boolean; simulation: boolean }
// `locale` es el idioma efectivo de la voz, el dictado y la asistencia (en-US con la interfaz en inglés); `variant` es la
// variante regional del español que eligió la persona y se conserva aunque la interfaz esté en inglés (ADR-042).
type Assistance = { locale: CareLocale; variant: CareVariant; enabled: boolean; remote: boolean; circle: string; request: (suffix?: string, init?: RequestInit) => Promise<Response>; clock: () => Promise<string>; prefs: Prefs }
type Prefs = { ready: boolean; simulation: boolean; message: string; choose: (value: string) => void }
const Context = createContext<Assistance | null>(null)
export const useCareAssistance = () => useContext(Context)
/** Idioma efectivo de la voz aunque no haya proveedor (lado médico, «Mi perfil»): el de la interfaz o es-AR. */
export function useCareLocale(): CareLocale {
  const assistance = useCareAssistance(), ui = useLocale()
  return assistance?.locale ?? effectiveCareLocale(ui, "es-AR")
}
const VARIANTS = ["es-AR", "es-MX", "es-ES"] as const satisfies readonly CareVariant[]
const VARIANT_KEYS = { "es-AR": "esAR", "es-MX": "esMX", "es-ES": "esES" } as const satisfies Record<CareVariant, string>
// `settings` en false deja la preferencia y el aviso de simulación a cargo de la pantalla
// (CareAssistanceSettings y CareAssistanceSimulation), en el lugar que su diseño les da.
export function CareAssistanceProvider({ circle, enabled, onDenied, children, settings = true }: { circle: string; enabled: boolean; onDenied: () => void; children: ReactNode; settings?: boolean }) {
  const t = useTranslations("careAssist.provider"), ui = useLocale()
  const [caps, setCaps] = useState<Capabilities | null>(null), [message, setMessage] = useState("")
  const allowed = useRef(enabled), epoch = useRef(0), controllers = useRef(new Set<AbortController>())
  useLayoutEffect(() => {
    allowed.current = enabled
    if (!enabled) { epoch.current++; stopCareAudio(); controllers.current.forEach(c => c.abort()) }
  }, [enabled])
  useEffect(() => {
    const pending = controllers.current
    const stop = () => { epoch.current++; stopCareAudio(); pending.forEach(c => c.abort()) }
    const hidden = () => { if (document.hidden && !systemPromptActive()) stop() }
    document.addEventListener("visibilitychange", hidden)
    window.addEventListener("pagehide", stop)
    return () => { stop(); document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", stop) }
  }, [circle])
  const request = useCallback(async (suffix = "", init?: RequestInit) => {
    if (!allowed.current || document.hidden) throw Error(t("errors.waitAccess"))
    const generation = epoch.current, controller = new AbortController()
    controllers.current.add(controller)
    const abort = () => controller.abort(), timer = setTimeout(abort, 55000)
    init?.signal?.addEventListener("abort", abort, { once: true })
    try {
      if (init?.signal?.aborted) controller.abort()
      const response = await fetch(`/api/care/circles/${circle}/assistance${suffix}`, { ...init, signal: controller.signal, cache: "no-store" })
      if (!allowed.current || generation !== epoch.current) throw Error(t("errors.contextChanged"))
      // A cancelled upload may not have reached reservation yet. Its missing
      // operation is not evidence that this patient's permission was revoked.
      if (response.status === 401 || (response.status === 404 && !suffix.startsWith("?operation=") && init?.method !== "DELETE")) { onDenied(); throw Error(t("errors.accessUnavailable")) }
      return response
    } finally { clearTimeout(timer); controllers.current.delete(controller); init?.signal?.removeEventListener("abort", abort) }
  }, [circle, onDenied, t])
  const clock = useCallback(async () => {
    const response = await request()
    if (!response.ok) throw Error(t("errors.clock"))
    const data = await response.json()
    if (!data.now || Number.isNaN(Date.parse(data.now))) throw Error(t("errors.dateUnavailable"))
    return data.now as string
  }, [request, t])
  useEffect(() => {
    let live = true
    if (enabled) void request().then(async r => {
      if (!r.ok) throw Error()
      const data = await r.json()
      // La RPC devuelve el idioma efectivo y la variante; una respuesta anterior a ADR-042 trae solo `locale`.
      if (live) setCaps({ now: data.now, enabled: data.enabled, simulation: data.simulation, variant: careVariantOf(data.variant ?? data.locale) })
    }).catch(() => { if (live) setMessage(t("loadError")) })
    return () => { live = false }
  }, [enabled, request, t])
  async function preference(value: string) {
    stopCareAudio()
    const generation = ++epoch.current, controller = new AbortController()
    controllers.current.forEach(c => c.abort())
    controllers.current.add(controller)
    try {
      const response = await fetch("/api/care/preferences", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locale: careVariantSchema.parse(value) }), cache: "no-store", signal: controller.signal })
      if (!response.ok) throw Error()
      if (!allowed.current || epoch.current !== generation) return
      const data = await response.json()
      setCaps(c => c && { ...c, variant: careVariantOf(data.variant ?? data.locale) }); setMessage(t("saved"))
    } catch { if (allowed.current && epoch.current === generation) setMessage(t("saveError")) }
    finally { controllers.current.delete(controller) }
  }
  const variant = caps?.variant ?? "es-AR", locale = effectiveCareLocale(ui, variant), english = locale === "en-US"
  const prefs = { ready: Boolean(caps), simulation: Boolean(caps?.simulation), message, choose: (value: string) => void preference(value) }
  return <Context.Provider value={{ circle, enabled, remote: Boolean(caps?.enabled), locale, variant, request, clock, prefs }}>
    {settings && <details className="care-assistance-settings">
      <summary>{t("settings.summary")}</summary>
      {english ? <p className="care-note">{t("settings.followsApp")}</p> : <label>{t("settings.label")}
        <select aria-label={t("settings.aria")} value={variant} disabled={!enabled || !caps} onChange={e => void preference(e.target.value)}>
          {VARIANTS.map(value => <option key={value} value={value}>{t(`variants.${VARIANT_KEYS[value]}`)}</option>)}
        </select>
      </label>}
      <p className="care-note">{t("settings.note")}</p>
      {!caps?.enabled && <p className="care-note">{t("settings.noRemote")}</p>}
      {message && <p role="status">{message}</p>}
    </details>}
    {settings && caps?.simulation && <p className="care-alert" role="status">{t("simulation")}</p>}
    {children}
  </Context.Provider>
}
/** Aviso de extracción simulada, junto a la carga desde foto, voz o texto. */
export function CareAssistanceSimulation() {
  const a = useCareAssistance(), t = useTranslations("careAssist.provider")
  return a?.prefs.simulation ? <p className="rounded-2xl bg-care-amber-soft px-4 py-3 text-[0.9375rem]" role="status">{t("simulation")}</p> : null
}
/** Preferencia de voz e idioma de la cuenta, como bloque contraído al final de la pantalla. */
export function CareAssistanceSettings() {
  const a = useCareAssistance(), t = useTranslations("careAssist.provider")
  if (!a) return null
  return <details className="cuidado-card p-5">
    <summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("settings.summary")}</summary>
    <div className="mt-3 space-y-3">
      {/* Con la interfaz en inglés la voz usa el inglés: la variante del español no aplica (ADR-042). */}
      {a.locale === "en-US" ? <p className="text-[0.9375rem]">{t("settings.followsApp")}</p> : <label className="block space-y-1.5"><span className="cuidado-label">{t("settings.label")}</span>
        <select className="cuidado-field" aria-label={t("settings.aria")} value={a.variant} disabled={!a.enabled || !a.prefs.ready} onChange={e => a.prefs.choose(e.target.value)}>
          {VARIANTS.map(value => <option key={value} value={value}>{t(`variants.${VARIANT_KEYS[value]}`)}</option>)}
        </select>
      </label>}
      <p className="text-[0.9375rem] text-care-muted">{t("settings.note")}</p>
      {!a.remote && <p className="text-[0.9375rem] text-care-muted">{t("settings.noRemote")}</p>}
      {a.prefs.message && <p role="status" className="text-[0.9375rem]">{a.prefs.message}</p>}
    </div>
  </details>
}
