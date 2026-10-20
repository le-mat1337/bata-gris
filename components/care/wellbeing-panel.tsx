"use client"
import { careDateTime, sentence } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { CareReader } from "./care-reader"
import { stopCareAudio } from "./care-audio"
import { useWellbeingIO } from "./use-wellbeing-io"
import { CareRequestError } from "./use-care-io"
import { shiftDay } from "@/lib/care/follow-up"
import { careLocaleSchema } from "@/lib/care/assistance"
import {
  checkinQuestions, checkinLines, personalQuestion, wellbeingSections,
  wellbeingCommandSchema, wellbeingContextSchema, wellbeingDetailSchema, wellbeingListSchema, wellbeingReceiptSchema, wellbeingProblem,
  type Checkin, type WellbeingCommand, type WellbeingContext, type WellbeingDetail, type WellbeingEntry, type WellbeingList,
} from "@/lib/care/wellbeing"

type Draft = { id: string; version: number; kind: "checkin" | "note"; day: string; zone: string; referenceDay: string; zoneVersion: number; checkin: Partial<Checkin>; text: string }
const actionLabels: Record<string, string> = { zone: "Zona personal guardada", checkin_create: "Check-in guardado", checkin_correct: "Check-in corregido", note_create: "Nota guardada", note_correct: "Nota corregida", delete: "Contenido eliminado" }
const privacy = "Este espacio es de tu cuenta. No se comparte con integrantes del círculo ni personal médico por los permisos de la aplicación."
export function WellbeingPanel({ context, enabled, onDenied, onContext }: { context: WellbeingContext; enabled: boolean; onDenied: () => void; onContext: (c: WellbeingContext) => void }) {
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
      setUncertain(false); setPending(null); setReview(null); setDraft(null)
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
  return <>
    <section className="care-card wellbeing-intro"><p className="care-label">Espacio de {context.profile.name}</p><p>{privacy}</p><p className="care-note">Podés usarlo aunque ya no tengas pacientes vinculados. Es un lugar para registrar y reflexionar; no evalúa cómo cuidás.</p>{read("Escuchar sobre tu espacio", [privacy, "No necesitás completar un check-in para escribir una nota."])}</section>
    <details className="care-card wellbeing-settings" open={!context.zone || undefined}><summary>Tu calendario y la voz</summary>
      <p className="care-note">Zona personal: {context.zone ?? "sin confirmar"}. {context.today && `Hoy es ${context.today}.`} El dispositivo no cambia tu zona guardada.</p>
      <label>Zona horaria personal<select aria-label="Zona horaria personal" value={zone} onChange={e => { stopCareAudio(); setZone(e.target.value) }} disabled={locked || Boolean(draft)}><option value="">Elegir zona</option>{zones.map(z => <option key={z} value={z}>{z}</option>)}</select></label>
      {!context.zone && <p className="care-note">La opción inicial es una sugerencia de este dispositivo. Revisala antes de confirmar.</p>}
      <button className="care-small-button" disabled={!zone || locked || Boolean(draft)} onClick={e => { reviewTrigger.current = e.currentTarget; setReview({ action: "zone", zone, expectedVersion: context.zoneVersion, operationId: crypto.randomUUID(), reviewed: true }) }}>Revisar zona</button>
      <label>Idioma para escuchar<select aria-label="Idioma para escuchar" value={locale} disabled={locked} onChange={async e => {
        stopCareAudio()
        const value = careLocaleSchema.parse(e.target.value)
        // Account preference only; never includes personal text or a circle.
        try {
          await io("", { locale: value }, "PUT")
          await reloadContext()
        } catch { onDenied() }
      }}><option value="es-AR">Español · Argentina</option><option value="es-MX">Español · México</option><option value="es-ES">Español · España</option></select></label>
      <p className="care-note">La lectura usa voces españolas que el navegador declara locales. Si no hay una compatible, el texto sigue disponible. No se garantiza funcionamiento sin conexión.</p>
    </details>
    <p className="care-note">Dictado privado no disponible. Podés escribir y escuchar el texto con una voz compatible.</p>
    {message && <section className="care-card"><p role="status">{message}</p>{read("Escuchar resultado", [message])}</section>}
    {uncertain && pending && <section className="care-card care-alert"><p>No cambies el pedido hasta comprobarlo. El recibo pertenece a tu cuenta.</p><div className="care-actions"><button className="care-btn" disabled={busy} onClick={() => void send(pending, true)}>Comprobar resultado</button><button className="care-btn care-btn-outline" disabled={busy} onClick={() => void send(pending)}>Reintentar mismo pedido</button></div></section>}
    {loadError && <section className="care-card"><p role="alert">{loadError}</p><button className="care-small-button" onClick={() => setRefresh(n => n + 1)}>Reintentar lectura</button></section>}
    {context.zone && <>
      {!draft && <section className="care-card"><h2 className="care-label">Tu check-in de hoy · {context.today}</h2><p>{todayEntry ? "Registro guardado. Podés consultarlo o corregirlo." : "Sin registro de hoy. Podés registrar cuando quieras."}</p><div className="care-actions">
        <button className="care-btn" disabled={locked || loading || Boolean(loadError)} onClick={() => todayEntry ? void openEntry(todayEntry) : begin("checkin")}>{todayEntry ? "Ver check-in de hoy" : "Registrar check-in"}</button>
        <button className="care-btn care-btn-outline" disabled={locked} onClick={() => begin("note")}>Nueva nota privada</button>
      </div></section>}
      {draft && <section className="wellbeing-editor" ref={editor} tabIndex={-1} aria-label="Edición personal">
        <h2 className="care-label">{draft.version ? "Edición en curso" : draft.kind === "checkin" ? "Nuevo check-in" : "Nueva nota privada"}</h2>
        <p className="care-note">Nada se guarda al cerrar o navegar. Un borrador se descarta al salir de este espacio.</p>
        <fieldset disabled={locked}><div className="care-card"><label>Día del registro<input type="date" value={draft.day} min={!draft.version ? context.earliestDay ?? undefined : undefined} max={!draft.version ? context.today ?? undefined : undefined} disabled={Boolean(draft.version) || draft.kind === "note"} onChange={e => updateDraft({ day: e.target.value })} /></label><p className="care-note">Zona: {draft.zone}. {draft.version ? "Día y zona originales conservados." : "Se permiten hoy y los treinta días anteriores."}</p></div>
          {draft.kind === "checkin" ? <>
            {read("Escuchar preguntas y opciones", checkinQuestions.flatMap(q => [personalQuestion(q.title, locale), Object.values(q.options).join(". ")]))}
            {checkinQuestions.map(q => <fieldset key={q.key} className="care-card wellbeing-question"><legend>{personalQuestion(q.title, locale)}</legend><div className="wellbeing-options">{Object.entries(q.options).map(([value, label]) => <label key={value} className={draft.checkin[q.key] === value ? "selected" : ""}>
              <input type="radio" name={`personal-${q.key}`} value={value} checked={draft.checkin[q.key] === value} onChange={() => updateDraft({ checkin: { ...draft.checkin, [q.key]: value, ...(q.key === "ownTime" && value === "no" ? { activity: null } : {}) } })} />{label}
            </label>)}</div>
              {q.key === "ownTime" && draft.checkin.ownTime === "yes" && <label className="wellbeing-activity">¿Qué hiciste? · opcional<input value={draft.checkin.activity ?? ""} maxLength={300} onChange={e => updateDraft({ checkin: { ...draft.checkin, activity: e.target.value || null } })} placeholder="Por ejemplo, leer o caminar" /></label>}
            </fieldset>)}
          </> : <div className="care-card wellbeing-note-form"><label>Tu nota privada<textarea aria-label="Tu nota privada" value={draft.text} maxLength={4000} rows={6} onChange={e => updateDraft({ text: e.target.value })} placeholder="Algo que querés recordar o simplemente escribir para vos…" /></label><p className="care-note">{draft.text.length} / 4.000 caracteres</p>{read("Escuchar borrador de nota", [draft.text || "Todavía no escribiste una nota."])}</div>}
        </fieldset>
        {stale && <p className="care-alert" role="alert">Hay una versión más reciente. Tu borrador no se sobrescribió. Consultá lo guardado y cargalo para volver a editar.</p>}
        {!draft.version && (draft.referenceDay !== context.today || draft.zoneVersion !== context.zoneVersion) && <div className="care-alert"><p>Cambió el calendario personal. Tu borrador sigue fechado en {draft.day}.</p><button className="care-small-button" disabled={locked} onClick={() => updateDraft({ referenceDay: context.today!, zoneVersion: context.zoneVersion, zone: context.zone!, ...(draft.kind === "note" ? { day: context.today! } : {}) })}>Actualizar referencia para revisar</button></div>}
        <div className="care-actions"><button className="care-btn" disabled={locked || stale} onClick={e => { reviewTrigger.current = e.currentTarget; prepare() }}>Revisar antes de guardar</button><button className="care-btn care-btn-outline" disabled={locked} onClick={() => { stopCareAudio(); setDraft(null); setReview(null); setMessage("Borrador descartado. No se guardó.") }}>Descartar borrador</button></div>
        {stale && detail && <button className="care-small-button" onClick={() => begin(detail.entry.kind, detail.entry.day, detail.entry)}>Cargar versión guardada y descartar borrador</button>}
      </section>}
      {loading && <p role="status">Consultando tus registros…</p>}
      <section className="care-card"><h2 className="care-label">Tus últimos días</h2><label>Ver siete días hasta<input type="date" value={end ?? ""} min="1900-01-07" max="2199-12-31" disabled={locked} onChange={e => { stopCareAudio(); setPeriodEnd(e.target.value); setChecks(null) }} /></label>
        <div className="care-actions"><button className="care-small-button" disabled={locked || !end || end <= "1900-01-13"} onClick={() => { stopCareAudio(); setPeriodEnd(shiftDay(end!, -7)); setChecks(null) }}>Siete días anteriores</button><button className="care-small-button" disabled={locked} onClick={() => { stopCareAudio(); setPeriodEnd("") }}>Volver a hoy</button></div>
        {checks && <><p className="care-note">Del {checks.from} al {checks.to}, inclusive · {checks.items.length} de 7 días con registro. Días de calendario, sin puntajes.</p><div className="wellbeing-days">{Array.from({ length: 7 }, (_, i) => shiftDay(checks.to!, i - 6)).map(day => { const entry = checks.items.find(e => e.day === day); return <div className="wellbeing-day" key={day}><time dateTime={day}>{day.slice(8)}/{day.slice(5,7)}</time><span>{entry ? "Registrado" : "Sin registro"}</span><button className="care-small-button" disabled={locked || Boolean(draft) || !entry && (day < context.earliestDay! || day > context.today!)} onClick={() => entry ? void openEntry(entry) : begin("checkin", day)}>{entry ? "Consultar" : "Registrar"}<span className="sr-only"> {day}</span></button></div> })}</div>
        {checks.items.length > 0 && <details><summary>Respuestas declaradas en este período</summary>{checks.items.map(e => <div key={e.id} className="wellbeing-history-item"><strong>{e.day}</strong>{!("text" in e.content) && checkinLines(e.content).map((line, i) => <p key={i}>{line}</p>)}</div>)}{read("Escuchar los siete días", [`Del ${checks.from} al ${checks.to}. ${checks.items.length} de siete días con registro.`, ...checks.items.flatMap(e => wellbeingSections(e).flatMap(s => s.lines))])}</details>}</>}
      </section>
      <section className="care-card"><h2 className="care-label">Tus notas privadas</h2><p className="care-note">Independientes del check-in y de tus pacientes. Las más recientes aparecen primero; cada nota muestra su fecha de escritura.</p>
        {!notes?.items.length && !loading && !loadError && <p>Todavía no hay notas en esta página.</p>}
        {notes?.items.map(e => <article className="wellbeing-note" key={e.id}><p className="care-note">Escrita el {e.day} · versión {e.version}</p><p className="care-literal">{"text" in e.content ? e.content.text : ""}</p><button className="care-small-button" disabled={locked || Boolean(draft)} onClick={() => void openEntry(e)}>Abrir nota<span className="sr-only"> {e.id.slice(0,8)}</span></button></article>)}
        <div className="care-actions">{noteTrail.length > 0 && <button className="care-small-button" disabled={locked} onClick={() => { setNoteCursor(noteTrail[noteTrail.length - 1]); setNoteTrail(t => t.slice(0,-1)); setNotes(null) }}>Página anterior de notas</button>}{notes?.next && <button className="care-small-button" disabled={locked} onClick={() => { setNoteTrail(t => [...t, noteCursor]); setNoteCursor(notes.next); setNotes(null) }}>Más notas</button>}</div>
      </section>
      {detail && <section className="care-card wellbeing-detail" aria-label="Registro personal guardado"><h2>{detail.entry.kind === "checkin" ? "Check-in guardado" : "Nota privada guardada"}</h2>
        <p className="care-note">{detail.entry.day} · {detail.entry.zone} · versión {detail.entry.version}</p>
        {wellbeingSections(detail.entry).flatMap(s => s.lines).map((line, i) => <p className="care-literal" key={i}>{line}</p>)}
        <CareReader label="Escuchar registro guardado" enabled={enabled} locale={locale} sections={wellbeingSections(detail.entry)} />
        <p className="care-note">Creado: {sentence(careDateTime(detail.entry.createdAt, detail.entry.zone, locale))} Último guardado: {sentence(careDateTime(detail.entry.updatedAt, detail.entry.zone, locale))}</p>
        <div className="care-actions"><button className="care-btn care-btn-outline" disabled={locked || Boolean(draft)} onClick={() => begin(detail.entry.kind, detail.entry.day, detail.entry)}>Corregir registro</button><button className="care-small-button" disabled={locked || Boolean(draft)} onClick={e => { stopCareAudio(); reviewTrigger.current = e.currentTarget; setReview({ action: "delete", operationId: crypto.randomUUID(), id: detail.entry.id, expectedVersion: detail.entry.version, reviewed: true }) }}>Eliminar contenido</button><button className="care-small-button" onClick={() => { stopCareAudio(); setSelected(null); setDetail(null) }}>Cerrar detalle</button></div>
        <details><summary>Historia de cambios</summary><p className="care-note">Solo fechas, acciones y versiones. El contenido reemplazado no se conserva. Solo tu cuenta puede consultar esta historia.</p>{detail.history.map(h => <p key={h.version}>Versión {h.version} · {actionLabels[h.action]} · {careDateTime(h.at, detail.entry.zone, locale)}</p>)}{detail.next && <button className="care-small-button" onClick={async () => {
          try { const result = wellbeingDetailSchema.parse(await io(`?view=detail&id=${detail.entry.id}&beforeVersion=${detail.next}`)); setDetail(d => d?.entry.id === result.entry.id ? { ...result, history: [...d.history, ...result.history.filter(h => !d.history.some(old => old.version === h.version))] } : d) } catch { setMessage("No pudimos consultar más historia.") }
        }}>Más cambios</button>}</details>
      </section>}
    </>}
    <Dialog open={Boolean(review) && enabled} onOpenChange={open => { if (!open) { stopCareAudio(); setReview(null) } }}><DialogContent className="care-dialog wellbeing-review" onCloseAutoFocus={e => { e.preventDefault(); reviewTrigger.current?.focus() }}><DialogTitle>{review?.action === "delete" ? "Eliminar contenido personal" : "Revisar antes de confirmar"}</DialogTitle><DialogDescription>{privacy} Cerrar esta revisión no guarda.</DialogDescription>
      {reviewLines.map((line, i) => <p className="care-literal" key={i}>{line}</p>)}{read("Escuchar revisión", reviewLines)}
      <DialogFooter><button className="care-btn care-btn-outline" disabled={busy} onClick={() => { stopCareAudio(); setReview(null) }}>Volver sin guardar</button><button className="care-btn" disabled={busy || Boolean(pending)} onClick={() => review && void send(review)}>{busy ? "Comprobando guardado…" : review?.action === "delete" ? "Confirmar eliminación" : "Confirmar guardado"}</button></DialogFooter>
    </DialogContent></Dialog>
  </>
}
