"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { personalProfileReadSchema, type CircleItem, type PersonalProfile } from "@/lib/care/quick-items"
import type { CircleItemsState } from "./items"

// Perfil personal privado de la cuenta (registro, gustos, salud propia, médico de cabecera).
// Varias partes de la pantalla lo leen a la vez (el marco usa los alias de CU-10): al guardar, las
// demás instancias vuelven a leerlo para no mostrar ni pisar una versión vieja.
const SAVED = "care-profile-saved"
export function usePersonalProfile(enabled: boolean) {
  const t = useTranslations("careShell.profile")
  const [data, setData] = useState<PersonalProfile | null>(null)
  const self = useRef(Symbol("perfil"))
  const version = useRef(0)
  const current = useRef<PersonalProfile | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const [error, setError] = useState("")
  const reload = useCallback(async () => {
    try {
      const r = await fetch("/api/care/profile", { cache: "no-store", signal: AbortSignal.timeout(15000) })
      if (!r.ok) throw Error()
      const p = personalProfileReadSchema.parse(await r.json())
      version.current = p.version
      current.current = p.data
      setData(p.data)
      setError("")
    } catch {
      setError(t("loadError"))
    }
  }, [t])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(reload)
  }, [enabled, reload])
  useEffect(() => {
    if (!enabled) return
    const me = self.current
    const other = (e: Event) => (e as CustomEvent<symbol>).detail !== me && void reload()
    window.addEventListener(SAVED, other)
    return () => window.removeEventListener(SAVED, other)
  }, [enabled, reload])
  // Guarda un cambio parcial sobre la última versión leída (conflicto explícito si cambió en otra sesión).
  // Los guardados se encadenan para que dos toques seguidos no pisen la versión.
  const save = useCallback(
    (patch: Partial<PersonalProfile>) => {
      const run = queue.current.catch(() => {}).then(async () => {
        const next = { ...(current.current ?? {}), ...patch }
        const r = await fetch("/api/care/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedVersion: version.current, data: next }) })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) {
          if (r.status === 409) await reload()
          throw Error(d.error || t("saveError"))
        }
        version.current = d.version
        current.current = next
        setData(next)
        window.dispatchEvent(new CustomEvent(SAVED, { detail: self.current }))
      })
      queue.current = run
      return run
    },
    [reload, t],
  )
  return { data, error, reload, save }
}
export type PersonalProfileState = ReturnType<typeof usePersonalProfile>

// «Mis turnos» del contexto «Yo»: viven en el perfil propio con la misma forma que los del círculo.
export function useOwnTurnos(profile: PersonalProfileState): CircleItemsState {
  const items = useMemo<CircleItem[] | null>(
    () =>
      profile.data
        ? (profile.data.turnosPropios ?? []).map((t) => ({
            id: t.id,
            kind: "turno" as const,
            data: t,
            version: 1,
            creator: { id: t.id, name: "", at: "" },
            updater: { id: t.id, name: "", at: "" },
          }))
        : null,
    [profile.data],
  )
  const write = useCallback(
    async (item: CircleItem | null, data: Record<string, unknown> | null, remove = false) => {
      const list = profile.data?.turnosPropios ?? []
      const id = item?.id ?? crypto.randomUUID()
      const entry = { id, medico: String(data?.medico ?? ""), especialidad: String(data?.especialidad ?? ""), fecha: (data?.fecha as string | null) ?? null, hora: (data?.hora as string | null) ?? null }
      await profile.save({ turnosPropios: remove ? list.filter((t) => t.id !== id) : item ? list.map((t) => (t.id === id ? entry : t)) : [...list, entry] })
    },
    [profile],
  )
  return { items, error: profile.error, reload: profile.reload, write }
}
