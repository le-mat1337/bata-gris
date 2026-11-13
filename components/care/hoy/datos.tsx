"use client"
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { useTranslations } from "next-intl"
import { circleItemsSchema, type CircleItem } from "@/lib/care/quick-items"
import type { CareInstruction } from "@/lib/care/instructions"
import { conteoDia, porVencer, tramitesSinFecha, turnosDeHoy, turnosProximos, turnosSinConfirmar, type Dia } from "@/lib/care/hoy"
import { TONO_VOS, tonoPersona, type TonoPersona } from "@/lib/care/personas"
import type { CarePerson } from "../proto/people"
import { useFollow, type FollowState, type Habit } from "../proto/use-follow"
import { useInstructions } from "../proto/use-instructions"
import { useOwnTurnos, usePersonalProfile } from "../proto/profile"
import { personLabel } from "../frame/care-frame"
import { isDone, todayItems } from "../sections/today"

// C1 (minuta UX del 29/10, ADR-037): lo del día de todas las personas, juntado en el navegador con las mismas APIs de
// cada pantalla (spec, enfoque 1). Un pedido por círculo y tipo; el seguimiento CU-03 de cada persona lo pide un
// componente sin interfaz por persona, que publica su estado acá. El inicio y «Tu día de hoy» leen de este proveedor.

export type PersonaDia = { id: string; person: CarePerson | null; nombre: string; tono: TonoPersona }
/** Un turno o trámite de un círculo (se puede tildar) o un turno propio del perfil (`item` nulo, solo se muestra). */
export type Fila = { persona: PersonaDia; item: CircleItem | null; data: Record<string, unknown> }
export type Ocasion = { habit: Habit; occasion: Habit["today"][number] }
type Seguimiento = { follow: FollowState; records: CareInstruction[] | null }
type Items = { turno: CircleItem[] | null; tramite: CircleItem[] | null; error: boolean }
type People = { yo: CarePerson | null; familiares: CarePerson[] }

const hoyLocal = (): Dia => new Date().toLocaleDateString("en-CA")

function useDiaState(people: People, enabled: boolean) {
  const t = useTranslations("careToday")
  const tw = useTranslations("careWellbeing")
  const profile = usePersonalProfile(enabled)
  const propios = useOwnTurnos(profile)
  const aliases = useMemo(() => profile.data?.personas ?? {}, [profile.data])
  const [hoy, setHoy] = useState(hoyLocal)
  // La cuidadora es «Vos» (violeta); si además es paciente de su propio círculo, ese círculo también es «Vos».
  const personas = useMemo<PersonaDia[]>(
    () => [
      ...(people.yo ? [{ id: people.yo.circleId, person: people.yo, nombre: t("you"), tono: TONO_VOS }] : []),
      ...people.familiares.map((p) => ({ id: p.circleId, person: p, nombre: personLabel(p, people.familiares, aliases, tw), tono: tonoPersona(p.colorIndex) })),
    ],
    [people, aliases, t, tw],
  )
  const vos = useMemo<PersonaDia>(() => ({ id: "vos", person: null, nombre: t("you"), tono: TONO_VOS }), [t])
  const [items, setItems] = useState<Record<string, Items>>({})
  const [seguimientos, setSeguimientos] = useState<Record<string, Seguimiento>>({})

  const cargar = useCallback(async (circleId: string) => {
    const pedir = async (kind: "turno" | "tramite") => {
      // Con tiempo límite, como el seguimiento: una conexión colgada termina en el aviso de error, no en el esqueleto.
      const r = await fetch(`/api/care/circles/${circleId}/items?kind=${kind}`, { cache: "no-store", signal: AbortSignal.timeout(15000) })
      if (!r.ok) throw Error()
      return circleItemsSchema.parse(await r.json()).items
    }
    const [turno, tramite] = await Promise.allSettled([pedir("turno"), pedir("tramite")])
    setItems((prev) => ({
      ...prev,
      [circleId]: {
        turno: turno.status === "fulfilled" ? turno.value : (prev[circleId]?.turno ?? null),
        tramite: tramite.status === "fulfilled" ? tramite.value : (prev[circleId]?.tramite ?? null),
        error: turno.status === "rejected" || tramite.status === "rejected",
      },
    }))
  }, [])
  const ids = personas.map((p) => p.id).join(",")
  useEffect(() => {
    if (enabled) for (const id of ids.split(",").filter(Boolean)) void Promise.resolve().then(() => cargar(id))
  }, [enabled, ids, cargar])

  /** Guarda un turno o trámite con la versión leída y recarga ese círculo; un conflicto vuelve como error. */
  const escribir = useCallback(
    async (fila: Fila, data: Record<string, unknown>) => {
      if (!fila.item) throw Error(t("rows.editInOwn"))
      const r = await fetch(`/api/care/circles/${fila.persona.id}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: fila.item.id, kind: fila.item.kind, expectedVersion: fila.item.version, delete: false, data }),
      })
      const d = await r.json().catch(() => ({}))
      await cargar(fila.persona.id)
      if (!r.ok) throw Error(d.error || t("rows.saveError"))
    },
    [cargar, t],
  )
  const publicar = useCallback((id: string, s: Seguimiento) => setSeguimientos((prev) => ({ ...prev, [id]: s })), [])
  // La plataforma instalada puede quedar abierta de un día para otro: al volver a mirarla, si cambió el día se
  // recalcula «hoy» y se recarga todo (el seguimiento recalcula su día en cada lectura).
  useEffect(() => {
    if (!enabled) return
    const volver = () => {
      if (document.visibilityState !== "visible" || hoyLocal() === hoy) return
      setHoy(hoyLocal())
      for (const id of ids.split(",").filter(Boolean)) void cargar(id)
      for (const seg of Object.values(seguimientos)) void seg.follow.reload()
    }
    document.addEventListener("visibilitychange", volver)
    window.addEventListener("focus", volver)
    return () => {
      document.removeEventListener("visibilitychange", volver)
      window.removeEventListener("focus", volver)
    }
  }, [enabled, hoy, ids, cargar, seguimientos])
  return { hoy, personas, vos, items, seguimientos, propios: propios.items, perfilError: profile.error, recargarPerfil: profile.reload, cargar, escribir, publicar }
}

type DiaState = ReturnType<typeof useDiaState>
const DiaContext = createContext<DiaState | null>(null)

/** Seguimiento de una persona (CU-03): sin interfaz, publica las ocasiones y las indicaciones para nombrarlas. */
function SeguimientoDe({ p, enabled, onDenied, publicar }: { p: CarePerson; enabled: boolean; onDenied: () => void; publicar: DiaState["publicar"] }) {
  const follow = useFollow(p, enabled, onDenied)
  const instructions = useInstructions(p, enabled, onDenied)
  const { habits, error } = follow
  const records = instructions.records
  useEffect(() => {
    publicar(p.circleId, { follow, records })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `follow` cambia de identidad en cada render: se publica cuando cambia lo que se muestra.
  }, [p.circleId, habits, error, records, publicar])
  return null
}

export function DiaProvider({ people, enabled, onDenied, children }: { people: People; enabled: boolean; onDenied: () => void; children: ReactNode }) {
  const state = useDiaState(people, enabled)
  return (
    <DiaContext.Provider value={state}>
      {state.personas.map((p) => p.person && <SeguimientoDe key={p.id} p={p.person} enabled={enabled} onDenied={onDenied} publicar={state.publicar} />)}
      {children}
    </DiaContext.Provider>
  )
}

/** Lo del día ya ordenado: grupos de «Tu día de hoy», lo que vence, los turnos próximos y el conteo. */
export function useDia() {
  const s = useContext(DiaContext)
  // i18n-ignore: error de programación, no se muestra
  if (!s) throw Error("useDia fuera de DiaProvider")
  const { hoy, personas, vos, items, seguimientos, propios } = s
  return useMemo(() => {
    const de = (kind: "turno" | "tramite") =>
      personas.flatMap((persona) => (items[persona.id]?.[kind] ?? []).map((item): Fila => ({ persona, item, data: item.data })))
    const turnos = [...de("turno"), ...(propios ?? []).map((t): Fila => ({ persona: vos, item: null, data: t.data }))]
    const tramites = de("tramite")
    const ocasiones = personas.map((persona) => {
      const seg = seguimientos[persona.id]
      const lista: Ocasion[] = todayItems(seg?.follow.habits ?? null)
      return { persona, seguimiento: seg ?? null, lista }
    })
    const sinConfirmar = turnosSinConfirmar(turnos.filter((t) => t.item), hoy)
    const turnosHoy = turnosDeHoy(turnos, hoy)
    const vence = porVencer(tramites, hoy)
    const pendientes = tramitesSinFecha(tramites, hoy)
    const todas = ocasiones.flatMap((o) => o.lista)
    const conteo = conteoDia({ ocasiones: { total: todas.length, hechas: todas.filter((o) => isDone(o.occasion)).length }, turnosHoy, sinConfirmar, vence, pendientes })
    const cargando =
      propios === null && !s.perfilError ? true : personas.some((p) => !items[p.id] || (!items[p.id].error && (!items[p.id].turno || !items[p.id].tramite)) || (p.person && !seguimientos[p.id]?.follow.habits && !seguimientos[p.id]?.follow.error))
    const errores = personas.filter((p) => items[p.id]?.error)
    // Lo que no se pudo consultar: con alguna falla no se puede decir «Todo tranquilo» ni «nada para tildar».
    const sinSeguimiento = ocasiones.filter((o) => o.seguimiento?.follow.error)
    const fallo = errores.length > 0 || sinSeguimiento.length > 0 || Boolean(s.perfilError)
    return {
      hoy, personas, ocasiones, sinConfirmar, turnosHoy, vence, pendientes, proximos: turnosProximos(turnos, hoy), conteo, cargando, errores, sinSeguimiento, fallo,
      perfilError: s.perfilError, recargarPerfil: () => void s.recargarPerfil(), reintentar: (p: PersonaDia) => void s.cargar(p.id), escribir: s.escribir,
    }
  }, [s, hoy, personas, vos, items, seguimientos, propios])
}
