"use client"
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { careLocale, careLocaleSchema, type CareLocale } from "@/lib/care/assistance"
import { stopCareAudio } from "./care-audio"
import { systemPromptActive } from "./system-prompt"
type Capabilities = { locale: CareLocale; now: string; enabled: boolean; simulation: boolean }
type Assistance = { locale: CareLocale; enabled: boolean; remote: boolean; circle: string; request: (suffix?: string, init?: RequestInit) => Promise<Response>; clock: () => Promise<string> }
const Context = createContext<Assistance | null>(null)
export const useCareAssistance = () => useContext(Context)
export function CareAssistanceProvider({ circle, enabled, onDenied, children, settings = true }: { circle: string; enabled: boolean; onDenied: () => void; children: ReactNode; settings?: boolean }) {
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
    if (!allowed.current || document.hidden) throw Error("Esperá a que se compruebe el acceso.")
    const generation = epoch.current, controller = new AbortController()
    controllers.current.add(controller)
    const abort = () => controller.abort(), timer = setTimeout(abort, 55000)
    init?.signal?.addEventListener("abort", abort, { once: true })
    try {
      if (init?.signal?.aborted) controller.abort()
      const response = await fetch(`/api/care/circles/${circle}/assistance${suffix}`, { ...init, signal: controller.signal, cache: "no-store" })
      if (!allowed.current || generation !== epoch.current) throw Error("El contexto cambió.")
      // A cancelled upload may not have reached reservation yet. Its missing
      // operation is not evidence that this patient's permission was revoked.
      if (response.status === 401 || (response.status === 404 && !suffix.startsWith("?operation=") && init?.method !== "DELETE")) { onDenied(); throw Error("Acceso no disponible.") }
      return response
    } finally { clearTimeout(timer); controllers.current.delete(controller); init?.signal?.removeEventListener("abort", abort) }
  }, [circle, onDenied])
  const clock = useCallback(async () => {
    const response = await request()
    if (!response.ok) throw Error("No pudimos comprobar la fecha de referencia.")
    const data = await response.json()
    if (!data.now || Number.isNaN(Date.parse(data.now))) throw Error("Fecha no disponible.")
    return data.now as string
  }, [request])
  useEffect(() => {
    let live = true
    if (enabled) void request().then(async r => {
      if (!r.ok) throw Error()
      const data = await r.json()
      if (live) setCaps({ ...data, locale: careLocale(data.locale) })
    }).catch(() => { if (live) setMessage("No pudimos consultar la asistencia. La carga manual sigue disponible.") })
    return () => { live = false }
  }, [enabled, request])
  async function preference(value: string) {
    stopCareAudio()
    const generation = ++epoch.current, controller = new AbortController()
    controllers.current.forEach(c => c.abort())
    controllers.current.add(controller)
    try {
      const response = await fetch("/api/care/preferences", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locale: careLocaleSchema.parse(value) }), cache: "no-store", signal: controller.signal })
      if (!response.ok) throw Error()
      if (!allowed.current || epoch.current !== generation) return
      const data = await response.json()
      setCaps(c => c && { ...c, locale: careLocale(data.locale) }); setMessage("Preferencia guardada para tu cuenta.")
    } catch { if (allowed.current && epoch.current === generation) setMessage("No pudimos guardar la preferencia. Se conserva la anterior.") }
    finally { controllers.current.delete(controller) }
  }
  return <Context.Provider value={{ circle, enabled, remote: Boolean(caps?.enabled), locale: caps?.locale || "es-AR", request, clock }}>
    {settings && <details className="care-assistance-settings">
      <summary>Voz e idioma</summary>
      <label>Cómo preferís escuchar y usar la asistencia
        <select aria-label="Idioma de la asistencia" value={caps?.locale || "es-AR"} disabled={!enabled || !caps} onChange={e => void preference(e.target.value)}>
          <option value="es-AR">Español · Argentina (vos)</option><option value="es-MX">Español · México (tú)</option><option value="es-ES">Español · España (tú)</option>
        </select>
      </label>
      <p className="care-note">Es una preferencia de tu cuenta. No cambia al paciente, la pauta ni su zona horaria. La lectura usa voces que el navegador declara locales; su disponibilidad depende del dispositivo. No se garantiza uso sin conexión.</p>
      {!caps?.enabled && <p className="care-note">Foto y transcripción no disponibles en este entorno. La carga manual y la lectura compatible siguen disponibles.</p>}
      {message && <p role="status">{message}</p>}
    </details>}
    {caps?.simulation && <p className="care-alert" role="status">Prueba local: extracción y transcripción simuladas. No es reconocimiento real.</p>}
    {children}
  </Context.Provider>
}
