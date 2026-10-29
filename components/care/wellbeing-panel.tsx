"use client"
import { careDateTime, sentence } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { CalendarDays, Check, ChevronLeft, Globe, History, Lock, Pencil, Plus, Trash2, X } from "lucide-react"
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { CareReader } from "./care-reader"
import { stopCareAudio } from "./care-audio"
import { useWellbeingIO } from "./use-wellbeing-io"
import { CareRequestError } from "./use-care-io"
import { shiftDay } from "@/lib/care/follow-up"
import { careLocaleSchema } from "@/lib/care/assistance"
import { zoneLabel } from "./proto/habit-confirm"
import { Card, CardTitle, DateParts, Note, btnSm } from "./sections/ui"
import {
  checkinQuestions, checkinLines, personalQuestion, wellbeingSections,
  wellbeingCommandSchema, wellbeingContextSchema, wellbeingDetailSchema, wellbeingListSchema, wellbeingReceiptSchema, wellbeingProblem,
  type Checkin, type WellbeingCommand, type WellbeingContext, type WellbeingDetail, type WellbeingEntry, type WellbeingList,
} from "@/lib/care/wellbeing"

type Draft = { id: string; version: number; kind: "checkin" | "note"; day: string; zone: string; referenceDay: string; zoneVersion: number; checkin: Partial<Checkin>; text: string }
const actionLabels: Record<string, string> = { zone: "Zona personal guardada", checkin_create: "Check-in guardado", checkin_correct: "Check-in corregido", note_create: "Nota guardada", note_correct: "Nota corregida", delete: "Contenido eliminado" }
const privacy = "Este espacio es de tu cuenta. No se comparte con integrantes del círculo ni personal médico por los permisos de la aplicación."
// Espacio privado de la cuenta (CU-09). Un solo motor con tres vistas (rework L8): «hoy» (check-in y tus
// últimos días, en Bienestar), «notas» (notas privadas, en el Diario) y «ajustes» (zona e idioma, en Mi perfil
// de bienestar). La lógica de recibos, conflictos, corrección y eliminación es la misma en las tres.
type Mode = "hoy" | "notas" | "ajustes"
const dayName = (day: string) => new Date(day + "T12:00:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" }).replace(/^./, c => c.toUpperCase())
const optionLabel = (key: keyof Checkin, value: string | null | undefined) => (checkinQuestions.find(q => q.key === key)?.options as Record<string, string> | undefined)?.[value ?? ""] ?? ""
/** Respuestas de un día en una línea, tal como se eligieron (sin puntaje). */
export function checkinShort(c: Checkin) {
  return [`Dormiste ${optionLabel("sleep", c.sleep).toLowerCase()}`, optionLabel("feeling", c.feeling), c.ownTime === "yes" ? `Tuviste un momento para vos${c.activity ? ` (${c.activity})` : ""}` : "Sin momento para vos", `No dabas más: ${optionLabel("overwhelmed", c.overwhelmed).toLowerCase()}`].join(" · ")
}
export function WellbeingPanel({ context, enabled, onDenied, onContext, mode = "hoy", gustos = [], noteExtra, noteAside, onSaved }: { context: WellbeingContext; enabled: boolean; onDenied: () => void; onContext: (c: WellbeingContext) => void; mode?: Mode; gustos?: string[]; noteExtra?: (locked: boolean) => ReactNode; noteAside?: (entry: WellbeingEntry) => ReactNode; onSaved?: (command: WellbeingCommand) => void }) {
  const io = useWellbeingIO(enabled, onDenied)
  const [checks, setChecks] = useState<WellbeingList | null>(null), [notes, setNotes] = useState<WellbeingList | null>(null)
  const [todayRecord, setTodayRecord] = useState<WellbeingEntry | null>(null)
  const [periodEnd, setPeriodEnd] = useState(""), [noteCursor, setNoteCursor] = useState<string | null>(null), [noteTrail, setNoteTrail] = useState<(string | null)[]>([])
  const [selected, setSelected] = useState<string | null>(null), [detail, setDetail] = useState<WellbeingDetail | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null), [zone, setZone] = useState(context.zone ?? ""), [zones, setZones] = useState<string[]>(["UTC", "America/Argentina/Tucuman"])
  const [review, setReview] = useState<WellbeingCommand | null>(null), [pending, setPending] = useState<WellbeingCommand | null>(null)
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false), [message, setMessage] = useState(""), [loadError, setLoadError] = useState("")
  const [refresh, setRefresh] = useState(0), [loading, setLoading] = useState(true)
  const sending = useRef(false), generation = useRef(0), editor = useRef<HTMLElement>(null), reviewTrigger = useRef<HTMLButtonElement | null>(null)
  const locale = context.locale, end = periodEnd || context.today, locked = busy || Boolean(pending)
  const editId = draft?.version ? draft.id : null
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read browser-supported zones after hydration.
    setZones([...new Set(["UTC", "America/Argentina/Tucuman", context.zone ?? "UTC", ...Intl.supportedValuesOf("timeZone")])].sort())
    if (!context.zone) setZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- Browser zone is only an initial, explicitly confirmed suggestion.
  useEffect(() => {
    if (!enabled) return
    const ticket = ++generation.current
    let live = true
    async function load() {
      try {
        const [checkData, noteData, currentData] = await Promise.all([
          end ? io(`?view=checkin&to=${end}`) : Promise.resolve(null),
          io(`?view=note${noteCursor ? `&before=${noteCursor}` : ""}`),
          context.today && end !== context.today ? io(`?view=checkin&to=${context.today}`) : Promise.resolve(null),
        ])
        if (!live || ticket !== generation.current) return
        setTodayRecord((currentData ? wellbeingListSchema.parse(currentData) : checkData ? wellbeingListSchema.parse(checkData) : null)?.items.find(e => e.day === context.today) ?? null)
        setChecks(checkData ? wellbeingListSchema.parse(checkData) : null); setNotes(wellbeingListSchema.parse(noteData)); setLoadError("")
        const entryId = selected ?? editId
        if (entryId) {
          try {
            const result = wellbeingDetailSchema.parse(await io(`?view=detail&id=${entryId}`))
            if (live && ticket === generation.current) setDetail(result)
          } catch (e) {
            if (!live || ticket !== generation.current) return
            if (e instanceof CareRequestError && e.status === 404) {
              stopCareAudio(); setSelected(null); setDetail(null); setDraft(d => d?.id === entryId ? null : d); setReview(null)
              setPending(p => p && "id" in p && p.id === entryId ? null : p); setUncertain(false)
              setMessage("El registro ya no está disponible. Se descartó su contenido de esta pantalla.")
            } else throw e
          }
        }
      } catch { if (live && ticket === generation.current) { setLoadError("No pudimos actualizar tus registros. Reintentá la lectura."); setChecks(null); setNotes(null); setDetail(null); stopCareAudio() } }
      finally { if (live && ticket === generation.current) setLoading(false) }
    }
    void load()
    return () => { live = false }
  }, [context.now, context.today, enabled, end, noteCursor, selected, editId, refresh, io])
  useEffect(() => {
    if (!draft && !pending) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [draft, pending])
  useEffect(() => { if (draft) editor.current?.focus() }, [draft?.id]) // eslint-disable-line react-hooks/exhaustive-deps -- Only entering a new editor moves focus.
  const read = useCallback((label: string, lines: string[]) => <CareReader label={label} enabled={enabled} locale={locale} sections={[{ title: label, lines }]} />, [enabled, locale])
  function begin(kind: Draft["kind"], day = context.today!, entry?: WellbeingEntry) {
    if (locked || !context.zone || !context.today) return
    stopCareAudio(); setMessage(""); setReview(null)
    setDraft({ id: entry?.id ?? crypto.randomUUID(), version: entry?.version ?? 0, kind, day: entry?.day ?? day, zone: entry?.zone ?? context.zone, referenceDay: context.today, zoneVersion: context.zoneVersion,
      checkin: entry && !("text" in entry.content) ? entry.content : {}, text: entry && "text" in entry.content ? entry.content.text : "" })
    setSelected(entry?.id ?? null); if (!entry) setDetail(null)
  }
  function updateDraft(change: Partial<Draft>) { stopCareAudio(); setReview(null); setMessage(""); setDraft(d => d && { ...d, ...change }) }
  function prepare() {
    if (!draft || locked) return
    const common = { operationId: crypto.randomUUID(), reviewed: true as const, id: draft.id, expectedVersion: draft.version }
    const command = draft.kind === "checkin"
      ? { ...common, action: draft.version ? "checkin_correct" : "checkin_create", content: { ...draft.checkin, activity: draft.checkin.ownTime === "yes" ? draft.checkin.activity?.trim() || null : null }, ...(!draft.version && { day: draft.day, referenceDay: draft.referenceDay, zoneVersion: draft.zoneVersion }) }
      : { ...common, action: draft.version ? "note_correct" : "note_create", text: draft.text, ...(!draft.version && { referenceDay: draft.referenceDay, zoneVersion: draft.zoneVersion }) }
    const parsed = wellbeingCommandSchema.safeParse(command)
    if (!parsed.success) { setMessage(draft.kind === "checkin" ? "Respondé las cuatro preguntas antes de revisar. La actividad es opcional." : "Escribí una nota de hasta 4.000 caracteres, con al menos un carácter no vacío."); return }
    const problem = wellbeingProblem(parsed.data)
    if (problem) { setMessage(problem); return }
    // A typed date skips the native min/max: check the same window before opening the review (HAL-16).
    if (draft.kind === "checkin" && !draft.version && context?.today && context.earliestDay && (draft.day > context.today || draft.day < context.earliestDay)) {
      setMessage("Elegí un día entre hoy y los treinta días anteriores, según tu zona personal.")
      return
    }
    stopCareAudio(); setReview(parsed.data)
  }
  async function reloadContext() { const c = wellbeingContextSchema.parse(await io("?view=context")); onContext(c); return c }
  async function send(command: WellbeingCommand, recover = false) {
    if (sending.current || !enabled) return
    sending.current = true; setBusy(true); stopCareAudio(); setMessage(""); setPending(command)
    try {
      const result = wellbeingReceiptSchema.parse(await (recover ? io(`?view=receipt&operation=${command.operationId}`) : io("", command)))
      if (result.state === "pending") { setUncertain(true); setReview(null); setMessage("Todavía no hay un recibo confirmado. Podés reintentar el mismo pedido."); return }
      setUncertain(false); setPending(null); setReview(null); setDraft(null); onSaved?.(command)
      setMessage(result.current?.deleted ? "Contenido eliminado. El recibo acredita la operación pasada y no restaura contenido." : `${actionLabels[command.action]}. Persistencia confirmada.`)
      setDetail(null); setSelected(null); setNotes(null); setChecks(null); setLoading(true)
      try { await reloadContext(); setRefresh(n => n + 1) } catch { onDenied() }
    } catch (e) {
      if (e instanceof CareRequestError && [400, 404, 409, 413].includes(e.status)) {
        setPending(null); setUncertain(false); setReview(null); setMessage(e.message); setRefresh(n => n + 1)
        if (e.status === 404) { setDraft(null); setDetail(null); setSelected(null) }
      } else { setUncertain(true); setReview(null); setMessage("Resultado incierto: el pedido pudo haberse guardado. Comprobá su recibo o reintentá el mismo pedido.") }
    } finally { sending.current = false; setBusy(false) }
  }
  function openEntry(entry: WellbeingEntry) {
    if (locked || draft) return
    stopCareAudio(); setDetail(null); setSelected(entry.id); setMessage("")

  }
  const todayEntry = todayRecord?.day === context.today ? todayRecord : null
  const reviewLines = !review ? [] : review.action === "zone" ? [`Zona personal: ${review.zone}. Solo afecta nuevos registros; no mueve tu historia.`]
    : review.action === "delete" ? ["Eliminar quita el contenido de la base activa. No se conserva el texto ni respuestas anteriores. No hay papelera. Quedan referencias técnicas privadas para evitar que un reintento lo restaure. Las copias de respaldo tienen su propio ciclo de conservación."]
    : [`Día ${draft?.day}. Zona ${draft?.zone}.`, ...(review.action.startsWith("checkin") && "content" in review ? checkinLines(review.content) : "text" in review ? [review.text] : []), ...(draft?.version ? ["La corrección reemplaza el contenido anterior, que no se conserva como versión recuperable."] : [])]
  const stale = Boolean(draft?.version && detail?.entry.id === draft.id && detail.entry.version !== draft.version)
  const btnO = `cuidado-btn-outline ${btnSm}`, btnG = `cuidado-btn-ghost ${btnSm}`, field = "cuidado-field"
  const status = <>
    {message && <p role="status" className="rounded-2xl bg-care-bg2 px-4 py-3 text-[0.9375rem]">{message}</p>}
    {uncertain && pending && <div role="alert" className="space-y-3 rounded-2xl bg-care-amber-soft p-4"><p>No cambies el pedido hasta comprobarlo. El recibo pertenece a tu cuenta.</p><div className="flex flex-wrap gap-2"><button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy} onClick={() => void send(pending, true)}>Comprobar resultado</button><button type="button" className={btnO} disabled={busy} onClick={() => void send(pending)}>Reintentar mismo pedido</button></div></div>}
    {loadError && <div role="alert" className="space-y-3 rounded-2xl bg-care-danger-soft p-4"><p>{loadError}</p><button type="button" className={btnO} onClick={() => setRefresh(n => n + 1)}>Reintentar lectura</button></div>}
  </>
  function reviewZone(e: { currentTarget: HTMLButtonElement }) { reviewTrigger.current = e.currentTarget; setReview({ action: "zone", zone, expectedVersion: context.zoneVersion, operationId: crypto.randomUUID(), reviewed: true }) }
  const zoneCard = (first: boolean) => <Card label="wb-zona">
    <CardTitle id="wb-zona" icon={Globe}>{first ? "Antes de tu primer registro" : "Tu zona horaria"}</CardTitle>
    <p className="mt-2">{first ? "Confirmá tu zona horaria para que cada registro quede en el día correcto." : `Zona personal: ${context.zone ? zoneLabel(context.zone) : "sin confirmar"}. El dispositivo no cambia tu zona guardada.`}</p>
    <div className="mt-3 space-y-1.5"><label className="cuidado-label" htmlFor="wb-zona-sel">Zona horaria personal</label>
      <select id="wb-zona-sel" className={field} value={zone} onChange={e => { stopCareAudio(); setZone(e.target.value) }} disabled={locked || Boolean(draft)}><option value="">Elegir zona</option>{zones.map(z => <option key={z} value={z}>{zoneLabel(z)}{z === context.zone ? " (actual)" : ""}</option>)}</select>
      {first && <p className="cuidado-hint">La opción inicial es la de este dispositivo. Revisala antes de confirmar.</p>}</div>
    <button type="button" className={`${first ? "cuidado-btn" : "cuidado-btn-outline"} ${btnSm} mt-3`} disabled={!zone || locked || Boolean(draft)} onClick={reviewZone}><Globe className="h-5 w-5" aria-hidden="true" />{first ? "Revisar zona" : "Cambiar zona"}</button>
  </Card>
  const detailCard = detail && <Card label="wb-detalle" className="space-y-3">
    <CardTitle id="wb-detalle" icon={Lock}>{detail.entry.kind === "checkin" ? `Check-in del ${dayName(detail.entry.day)}` : "Nota privada"}</CardTitle>
    <p className="text-[0.9375rem] text-care-muted">{dayName(detail.entry.day)} · hora de {zoneLabel(detail.entry.zone)} · versión {detail.entry.version}</p>
    {"text" in detail.entry.content ? <p className="care-literal whitespace-pre-wrap">{detail.entry.content.text}</p> : <ul className="space-y-1">{checkinLines(detail.entry.content).map((line, i) => <li key={i} className="care-literal">{line}</li>)}</ul>}
    {noteAside && detail.entry.kind === "note" && noteAside(detail.entry)}
    <CareReader label="Escuchar registro guardado" enabled={enabled} locale={locale} sections={wellbeingSections(detail.entry)} />
    <p className="text-[0.9375rem] text-care-muted">Creado: {sentence(careDateTime(detail.entry.createdAt, detail.entry.zone, locale))} Último guardado: {sentence(careDateTime(detail.entry.updatedAt, detail.entry.zone, locale))}</p>
    <div className="flex flex-wrap gap-2 border-t border-care-line pt-3"><button type="button" className={btnO} disabled={locked || Boolean(draft)} onClick={() => begin(detail.entry.kind, detail.entry.day, detail.entry)}><Pencil className="h-5 w-5" aria-hidden="true" />Corregir</button><button type="button" className={`${btnG} !text-care-danger-ink`} disabled={locked || Boolean(draft)} onClick={e => { stopCareAudio(); reviewTrigger.current = e.currentTarget; setReview({ action: "delete", operationId: crypto.randomUUID(), id: detail.entry.id, expectedVersion: detail.entry.version, reviewed: true }) }}><Trash2 className="h-5 w-5" aria-hidden="true" />Eliminar contenido</button><button type="button" className={btnG} onClick={() => { stopCareAudio(); setSelected(null); setDetail(null) }}><X className="h-5 w-5" aria-hidden="true" />Cerrar detalle</button></div>
    <details><summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium"><History className="h-5 w-5 text-care-purple-ink" aria-hidden="true" />Historia de cambios</summary><div className="space-y-2 pt-1"><p className="text-[0.9375rem] text-care-muted">Solo fechas, acciones y versiones. El contenido reemplazado no se conserva. Solo tu cuenta puede consultar esta historia.</p>{detail.history.map(h => <p key={h.version} className="text-[0.9375rem]">Versión {h.version} · {actionLabels[h.action]} · {careDateTime(h.at, detail.entry.zone, locale)}</p>)}{detail.next && <button type="button" className={btnG} onClick={async () => {
      try { const result = wellbeingDetailSchema.parse(await io(`?view=detail&id=${detail.entry.id}&beforeVersion=${detail.next}`)); setDetail(d => d?.entry.id === result.entry.id ? { ...result, history: [...d.history, ...result.history.filter(h => !d.history.some(old => old.version === h.version))] } : d) } catch { setMessage("No pudimos consultar más historia.") }
    }}>Más cambios</button>}</div></details>
  </Card>
  const editorTail = draft && <>
    {stale && <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">Hay una versión más reciente. Tu borrador no se sobrescribió. Consultá lo guardado y cargalo para volver a editar.</p>}
    {!draft.version && (draft.referenceDay !== context.today || draft.zoneVersion !== context.zoneVersion) && <div className="space-y-2 rounded-2xl bg-care-amber-soft p-3"><p>Cambió el calendario personal. Tu borrador sigue fechado el {dayName(draft.day)}.</p><button type="button" className={btnO} disabled={locked} onClick={() => updateDraft({ referenceDay: context.today!, zoneVersion: context.zoneVersion, zone: context.zone!, ...(draft.kind === "note" ? { day: context.today! } : {}) })}>Actualizar referencia para revisar</button></div>}
    <div className="flex flex-col gap-2 sm:flex-row"><button type="button" className="cuidado-btn sm:flex-1" disabled={locked || stale} onClick={e => { reviewTrigger.current = e.currentTarget; prepare() }}>Revisar antes de guardar</button><button type="button" className="cuidado-btn-outline" disabled={locked} onClick={() => { stopCareAudio(); setDraft(null); setReview(null); setMessage("Borrador descartado. No se guardó.") }}>Descartar borrador</button></div>
    {stale && detail && <button type="button" className={btnG} onClick={() => begin(detail.entry.kind, detail.entry.day, detail.entry)}>Cargar versión guardada y descartar borrador</button>}
    <Note icon={Lock}>Nada se guarda al cerrar o navegar. Un borrador se descarta al salir de este espacio.</Note>
  </>
  // El check-in de hoy se muestra listo para responder: el borrador empieza con la primera respuesta.
  const checkDraft = draft?.kind === "checkin" ? draft : null
  const blank = !draft && !todayEntry && !detail && Boolean(context.zone) && !loading && !loadError
  const answer = (key: keyof Checkin, value: string) => {
    if (!checkDraft) begin("checkin")
    updateDraft({ checkin: { ...(checkDraft?.checkin ?? {}), [key]: value, ...(key === "ownTime" && value === "no" ? { activity: null } : {}) } })
  }
  const checkinForm = (checkDraft || blank) && <section ref={checkDraft ? editor : undefined} tabIndex={-1} aria-labelledby="wb-checkin" className="cuidado-card space-y-5 p-5 focus:outline-none">
    <h2 id="wb-checkin" className="text-[1.0625rem] font-medium">{checkDraft?.version ? `Corregir el check-in del ${dayName(checkDraft.day)}` : `Check-in · ${dayName(checkDraft?.day ?? context.today!)}`}</h2>
    <fieldset disabled={locked} className="space-y-5">
      {checkDraft && !checkDraft.version && <DateParts id="wb-dia" legend="Día del registro" value={checkDraft.day} onChange={v => v && updateDraft({ day: v })} describedBy="wb-dia-ayuda" />}
      {checkDraft && !checkDraft.version && <p id="wb-dia-ayuda" className="cuidado-hint -mt-3">Hoy o los treinta días anteriores · hora de {zoneLabel(checkDraft.zone)}.</p>}
      {read("Escuchar preguntas y opciones", checkinQuestions.flatMap(q => [personalQuestion(q.title, locale), Object.values(q.options).join(". ")]))}
      {checkinQuestions.map(q => <fieldset key={q.key} className="space-y-2"><legend className="font-medium">{personalQuestion(q.title, locale)}</legend><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{Object.entries(q.options).map(([value, label]) => { const on = checkDraft?.checkin[q.key] === value; return <label key={value} className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border px-3 text-center ${on ? "border-care-purple bg-care-purple-soft font-medium text-care-purple-ink" : "border-care-line-strong bg-care-surface"} has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-care-purple`}>
        <input type="radio" className="sr-only" name={`personal-${q.key}`} value={value} checked={on} onChange={() => answer(q.key, value)} />{on && <Check className="h-4 w-4" aria-hidden="true" />}{label}
      </label> })}</div>
        {q.key === "ownTime" && checkDraft?.checkin.ownTime === "yes" && <div className="space-y-2 rounded-2xl bg-care-bg2 p-4">
          {gustos.length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label="Tus gustos">{gustos.map(g => { const v = g.replace(/^[^\p{L}]+/u, ""); const on = checkDraft.checkin.activity === v; return <button type="button" key={g} aria-pressed={on} className={`cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`} onClick={() => updateDraft({ checkin: { ...checkDraft.checkin, activity: on ? null : v } })}>{on && <Check className="h-4 w-4" aria-hidden="true" />}{v}</button> })}</div>}
          <label className="cuidado-label" htmlFor="wb-actividad">¿Qué hiciste? (opcional)</label>
          <input id="wb-actividad" className={field} value={checkDraft.checkin.activity ?? ""} maxLength={300} onChange={e => updateDraft({ checkin: { ...checkDraft.checkin, activity: e.target.value || null } })} placeholder="Por ejemplo, leer o caminar" />
        </div>}
      </fieldset>)}
    </fieldset>
    {checkDraft ? editorTail : <Note icon={Lock}>Se guarda en tu cuenta. No se comparte con tu familia ni con el médico.</Note>}
  </section>
  const savedToday = todayEntry && !draft && <Card label="wb-hoy">
    <p id="wb-hoy" className="flex items-center gap-2 font-medium text-care-green-ink"><Check className="h-5 w-5" aria-hidden="true" />Check-in de hoy guardado</p>
    {!("text" in todayEntry.content) && <p className="mt-1">{checkinShort(todayEntry.content)}.</p>}
    <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={btnO} disabled={locked || loading || Boolean(loadError)} onClick={() => void openEntry(todayEntry)}>Ver y corregir</button></div>
  </Card>
  const days = checks && <Card label="wb-dias">
    <CardTitle id="wb-dias" icon={CalendarDays} extra={<span className="cuidado-tag bg-care-bg2 text-care-ink">{checks.items.length} de 7 días registrados</span>}>Tus últimos días</CardTitle>
    <p className="mt-1 text-[0.9375rem] text-care-muted">Del {dayName(checks.from!).toLowerCase()} al {dayName(checks.to!).toLowerCase()}, inclusive · tus respuestas tal como las elegiste, sin puntajes.</p>
    <ul className="mt-1 divide-y divide-care-line">{Array.from({ length: 7 }, (_, i) => shiftDay(checks.to!, -i)).map(day => { const entry = checks.items.find(e => e.day === day); const allowed = !entry && day >= context.earliestDay! && day <= context.today!; return <li key={day} className="flex flex-wrap items-start justify-between gap-2 py-3">
      <span className="min-w-0 flex-1"><time dateTime={day} className="block font-medium">{dayName(day)}</time><span className={`block text-[0.9375rem] ${entry ? "" : "text-care-muted"}`}>{entry && !("text" in entry.content) ? checkinShort(entry.content) : "Sin registro"}</span></span>
      {(entry || allowed) && <button type="button" className={btnG} disabled={locked || Boolean(draft)} onClick={() => entry ? void openEntry(entry) : begin("checkin", day)}>{entry ? "Ver" : "Registrar"}<span className="sr-only"> {dayName(day)}</span></button>}
    </li> })}</ul>
    <div className="mt-2 flex flex-wrap gap-2 border-t border-care-line pt-3"><button type="button" className={btnO} disabled={locked || !end || end <= "1900-01-13"} onClick={() => { stopCareAudio(); setPeriodEnd(shiftDay(end!, -7)); setChecks(null) }}><ChevronLeft className="h-5 w-5" aria-hidden="true" />Siete días anteriores</button>{periodEnd && <button type="button" className={btnG} disabled={locked} onClick={() => { stopCareAudio(); setPeriodEnd("") }}>Volver a hoy</button>}</div>
    <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center text-[0.9375rem] text-care-purple-ink">Ver otra semana</summary><div className="pt-1"><DateParts id="wb-hasta" legend="Siete días hasta" value={end ?? ""} disabled={locked} onChange={v => { if (!v) return; stopCareAudio(); setPeriodEnd(v); setChecks(null) }} /></div></details>
    {checks.items.length > 0 && read("Escuchar los siete días", [`Del ${checks.from} al ${checks.to}. ${checks.items.length} de siete días con registro.`, ...checks.items.flatMap(e => wellbeingSections(e).flatMap(s => s.lines))])}
    <Note>Un día sin registro no cuenta como un día malo: solo no se registró.</Note>
  </Card>
  const noteDraft = draft?.kind === "note" ? draft : null
  const [shown, setShown] = useState(3)
  const notesBlock = <Card label="wb-notas" className="space-y-3">
    <CardTitle id="wb-notas" icon={Lock} extra={<span className="cuidado-tag bg-care-green-soft text-care-green-ink">Solo vos</span>}>Tus notas privadas</CardTitle>
    <p className="text-care-muted">Lo que escribas acá no lo ve tu familia ni el médico. No necesitás hacer un check-in para escribir.</p>
    {!context.zone ? <p className="text-[0.9375rem]">Para escribir notas, primero confirmá tu zona horaria en <Link className="cuidado-link" href="/cuidado/bienestar">Bienestar</Link>.</p>
      : !noteDraft ? <button type="button" className={`cuidado-btn ${btnSm}`} disabled={locked || Boolean(draft)} onClick={() => begin("note")}><Plus className="h-5 w-5" aria-hidden="true" />Nueva nota privada</button>
      : <section ref={editor} tabIndex={-1} aria-label="Edición personal" className="space-y-4 rounded-2xl bg-care-bg2 p-4 focus:outline-none">
        <h3 className="font-medium">{noteDraft.version ? "Corregir nota" : "Nueva nota privada"}</h3>
        <fieldset disabled={locked} className="space-y-4">
          <div><label className="cuidado-label" htmlFor="wb-nota">Tu nota</label><textarea id="wb-nota" className={field} value={noteDraft.text} maxLength={4000} rows={5} onChange={e => updateDraft({ text: e.target.value })} placeholder="Escribí lo que necesitás soltar…" /><p className="cuidado-hint mt-1.5">{noteDraft.text.length} / 4.000 caracteres</p></div>
          {!noteDraft.version && noteExtra?.(locked)}
          {read("Escuchar borrador de nota", [noteDraft.text || "Todavía no escribiste una nota."])}
        </fieldset>
        {editorTail}
      </section>}
    {notes && notes.items.length > 0 && <ul className="divide-y divide-care-line">{notes.items.slice(0, noteTrail.length || noteCursor ? notes.items.length : shown).map(e => <li key={e.id} className="space-y-1 py-3">
      <p className="text-[0.9375rem] text-care-muted">Escrita el {dayName(e.day)} · versión {e.version}</p>
      <p className="care-literal whitespace-pre-wrap">{"text" in e.content ? e.content.text : ""}</p>
      {noteAside?.(e)}
      <button type="button" className={`${btnG} -ml-3`} disabled={locked || Boolean(draft)} onClick={() => void openEntry(e)}>Abrir nota<span className="sr-only"> del {dayName(e.day)}</span></button>
    </li>)}</ul>}
    {notes && !notes.items.length && !loading && !loadError && <p className="text-care-muted">Todavía no escribiste notas.</p>}
    <div className="flex flex-wrap gap-2">{!noteTrail.length && !noteCursor && notes && notes.items.length > shown && <button type="button" className={btnG} onClick={() => setShown(notes.items.length)}>Ver todas en esta página ({notes.items.length})</button>}{noteTrail.length > 0 && <button type="button" className={btnG} disabled={locked} onClick={() => { setNoteCursor(noteTrail[noteTrail.length - 1]); setNoteTrail(t => t.slice(0, -1)); setNotes(null) }}>Notas más recientes</button>}{notes?.next && <button type="button" className={btnG} disabled={locked} onClick={() => { setNoteTrail(t => [...t, noteCursor]); setNoteCursor(notes.next); setNotes(null) }}>Notas anteriores</button>}</div>
    {detail?.entry.kind === "note" && detailCard}
  </Card>
  const localeCard = <Card label="wb-idioma" className="space-y-3">
    <CardTitle id="wb-idioma" icon={Globe}>Idioma para escuchar</CardTitle>
    <select aria-label="Idioma para escuchar" className={field} value={locale} disabled={locked} onChange={async e => {
      stopCareAudio()
      const value = careLocaleSchema.parse(e.target.value)
      // Account preference only; never includes personal text or a circle.
      try {
        await io("", { locale: value }, "PUT")
        await reloadContext()
      } catch { onDenied() }
    }}><option value="es-AR">Español · Argentina</option><option value="es-MX">Español · México</option><option value="es-ES">Español · España</option></select>
    <p className="text-[0.9375rem] text-care-muted">La lectura usa voces españolas que el navegador declara locales. Si no hay una compatible, el texto sigue disponible. No se garantiza funcionamiento sin conexión. El dictado privado todavía no está disponible.</p>
  </Card>
  const reviewDialog = <Dialog open={Boolean(review) && enabled} onOpenChange={open => { if (!open) { stopCareAudio(); setReview(null) } }}><DialogContent className="cuidado-dialog" onCloseAutoFocus={e => { e.preventDefault(); reviewTrigger.current?.focus() }}><DialogTitle className="cuidado-title text-[1.375rem]">{review?.action === "delete" ? "Eliminar contenido personal" : "Revisar antes de confirmar"}</DialogTitle><DialogDescription className="text-care-muted">{privacy} Cerrar esta revisión no guarda.</DialogDescription>
    <div className="space-y-2">{reviewLines.map((line, i) => <p className="care-literal" key={i}>{line}</p>)}</div>{read("Escuchar revisión", reviewLines)}
    <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row"><button type="button" className="cuidado-btn-outline" disabled={busy} onClick={() => { stopCareAudio(); setReview(null) }}>Volver sin guardar</button><button type="button" className="cuidado-btn" disabled={busy || Boolean(pending)} onClick={() => review && void send(review)}>{busy ? "Comprobando guardado…" : review?.action === "delete" ? "Confirmar eliminación" : "Confirmar guardado"}</button></DialogFooter>
  </DialogContent></Dialog>
  if (mode === "ajustes") return <>{status}{zoneCard(false)}{localeCard}<Note icon={Lock}>{privacy}</Note>{reviewDialog}</>
  if (mode === "notas") return <>{status}{notesBlock}{reviewDialog}</>
  return <>
    {status}
    {!context.zone && zoneCard(true)}
    {context.zone && <>
      {loading && !checks && <p role="status" className="text-care-muted">Consultando tus registros…</p>}
      {savedToday}
      {checkinForm}
      {detail?.entry.kind === "checkin" && detailCard}
      {days}
    </>}
    {reviewDialog}
  </>
}
