"use client"
import { useEffect, useRef, useState } from "react"
import { AlertTriangle, Check, CircleHelp, Eye, FileText, History, Pencil, Sparkles, Thermometer, Trash2, type LucideIcon } from "lucide-react"
import { emptyNews, type CareNews, type NewsCommand, type NewsContent, type NewsDetail } from "@/lib/care/news"
import type { CareInstruction } from "@/lib/care/instructions"
import { dayInZone, shiftDay } from "@/lib/care/follow-up"
import { careDate, careDateTime } from "@/lib/care/datetime"
import { instructionTitle } from "../instruction-summary"
import { CareRequestError } from "../use-care-io"
import { useToast } from "../proto/shell"
import type { NewsState } from "../proto/news"
import type { CircleItemsState } from "../proto/items"
import { Card, CardTitle, Choices, DateParts, Dl, ErrorBox, ModeToggle, Note, Tag, btnSm } from "./ui"

// Observaciones del Diario (CU-04, mockup 19): tipo con ícono y texto, carga en dos pasos y detalle con
// corregir, resolver y retirar. La familia declara; nada de esto es una confirmación médica.

export type Category = NewsContent["category"]
export const CATEGORIES: { key: Category; label: string; plural: string; icon: LucideIcon; tone: "rose" | "amber" | "green" | "purple" | "neutral" }[] = [
  { key: "symptom", label: "Síntoma", plural: "Síntomas", icon: Thermometer, tone: "rose" },
  { key: "behavior", label: "Conducta", plural: "Conductas", icon: Eye, tone: "amber" },
  { key: "difficulty", label: "Dificultad", plural: "Dificultades", icon: AlertTriangle, tone: "amber" },
  { key: "positive", label: "Positivo", plural: "Positivo", icon: Sparkles, tone: "green" },
  { key: "question", label: "Pregunta", plural: "Preguntas", icon: CircleHelp, tone: "purple" },
  { key: "general", label: "Nota", plural: "Notas", icon: FileText, tone: "neutral" },
]
/** Indicación por su texto: la recibida si es general, el título si es medicación. */
export const instructionName = (i: CareInstruction) => (i.current.content.kind === "general" && i.current.content.receivedText ? i.current.content.receivedText : instructionTitle(i.current.content))
export const category = (key: Category) => CATEGORIES.find((c) => c.key === key) ?? CATEGORIES[CATEGORIES.length - 1]

// Nivel de un síntoma (setNivel del prototipo): se guarda aparte, como complemento de la observación.
export type Nivel = "leve" | "moderado" | "grave" | "bien"
export const NIVELES: [Nivel, string][] = [
  ["leve", "Leve"],
  ["moderado", "Moderado"],
  ["grave", "Grave"],
  ["bien", "Bien"],
]
export const nivelOf = (niveles: CircleItemsState | null, id: string) => niveles?.items?.find((i) => i.data.newsId === id)?.data.nivel as Nivel | undefined

export function ObsTag({ n, nivel }: { n: CareNews; nivel?: Nivel }) {
  const c = n.current.content
  const cat = category(c.category)
  const extra = c.category === "question" ? (c.questionState === "resolved" ? "resuelta" : "pendiente") : c.category === "symptom" && nivel ? nivel : ""
  return (
    <Tag tone={cat.tone} icon={cat.icon}>
      {cat.label}
      {extra ? ` · ${extra}` : ""}
    </Tag>
  )
}

const relative = (day: string, today: string) => {
  if (day === today) return "Hoy"
  if (day === shiftDay(today, -1)) return "Ayer"
  return new Date(day + "T12:00:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric" }).replace(/^./, (c) => c.toUpperCase())
}
/** «Hoy · 18:40», «Martes 20 · solo el día» o «Ayer · fecha del hecho desconocida». */
export function obsWhen(n: CareNews, today: string) {
  const c = n.current.content
  const loaded = relative(n.creator.at.slice(0, 10), today)
  if (c.precision === "unknown") return `${loaded} · fecha del hecho desconocida`
  if (c.precision === "day" && c.date) return `${relative(c.date, today)} · solo el día`
  const at = new Date(c.at ?? n.creator.at)
  return `${relative(at.toLocaleDateString("en-CA"), today)} · ${at.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })}`
}

const NEWS_ZONE = "America/Argentina/Tucuman"
type When = "today" | "yesterday" | "other" | "unknown"
const WHEN: [When, string][] = [
  ["today", "Hoy"],
  ["yesterday", "Ayer"],
  ["other", "Otro día"],
  ["unknown", "No sé"],
]
function whenOf(c: NewsContent | undefined, today: string): When {
  if (!c) return "today"
  if (c.precision === "unknown") return "unknown"
  if (c.date === today) return "today"
  if (c.date === shiftDay(today, -1)) return "yesterday"
  return "other"
}

/** Nueva observación o corrección (con `initial`): completar, revisar y confirmar. */
export function ObservationForm({ news, instructions, niveles, initial, fixed, onDone, onCancel }: { news: NewsState; instructions: CareInstruction[] | null; niveles?: CircleItemsState | null; initial?: CareNews; fixed?: Category; onDone: () => void; onCancel: () => void }) {
  const toast = useToast()
  const today = dayInZone(NEWS_ZONE)
  const start = initial?.current.content
  const [cat, setCat] = useState<Category | null>(start?.category ?? fixed ?? null)
  const [text, setText] = useState(start?.text ?? "")
  const [when, setWhen] = useState<When>(whenOf(start, today))
  const [other, setOther] = useState(start?.precision === "day" && start.date && whenOf(start, today) === "other" ? start.date : "")
  const [related, setRelated] = useState(start?.instructionId ?? "")
  const [nivel, setNivel] = useState<Nivel>("bien")
  const [reason, setReason] = useState("")
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [pending, setPending] = useState<NewsCommand | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    field.current?.focus()
  }, [])
  const isQuestion = cat === "question"
  const active = (instructions ?? []).filter((i) => i.current.state === "active")
  const day = when === "today" ? today : when === "yesterday" ? shiftDay(today, -1) : when === "other" ? other : null
  const link = active.find((i) => i.id === related)
  function prepare() {
    if (!cat) return setError("Elegí qué querés anotar.")
    if (!text.trim()) {
      setError("Escribí lo que observaste.")
      field.current?.focus()
      return
    }
    if (initial && !reason.trim()) return setError("Contá el motivo de la corrección.")
    if (!isQuestion && when === "other" && (!other || other > today)) return setError("Elegí el día en que pasó (no puede ser futuro).")
    setError("")
    setReview(true)
    requestAnimationFrame(() => heading.current?.focus())
  }
  function content(): NewsContent {
    return {
      ...(start ?? emptyNews()),
      category: cat!,
      text: text.trim(),
      ...(isQuestion || when === "unknown" ? { precision: "unknown" as const, date: null, at: null, zone: null } : { precision: "day" as const, date: day, at: null, zone: NEWS_ZONE }),
      questionState: isQuestion ? (start?.questionState ?? "pending") : null,
      instructionId: link ? link.id : null,
      sourceVersion: link ? link.current.version : null,
      scheduleId: null,
      key: null,
      occasionDate: null,
    }
  }
  async function save(command?: NewsCommand) {
    const cmd: NewsCommand = command ?? {
      operationId: crypto.randomUUID(),
      newsId: initial?.id ?? crypto.randomUUID(),
      expectedVersion: initial?.current.version ?? 0,
      action: initial ? "correct" : "create",
      content: content(),
      reason: initial ? reason.trim() : null,
    }
    setPending(cmd)
    setBusy(true)
    try {
      await news.send(cmd)
      if (niveles && !initial && cmd.content?.category === "symptom") await niveles.write(null, { newsId: cmd.newsId, nivel }).catch(() => toast("La observación se guardó, pero no el nivel. Reintentá.", "error"))
      setPending(null)
      toast(initial ? "Observación corregida" : "Observación guardada")
      await news.reload()
      onDone()
    } catch (e) {
      if (e instanceof CareRequestError && e.status >= 400 && e.status < 500) {
        setPending(null)
        setReview(false)
      }
      setError(e instanceof CareRequestError && e.status === 409 ? "Otra persona cambió esta observación. Volvé al Diario, actualizá la lista y corregila de nuevo." : e instanceof Error ? e.message : "Resultado incierto. Comprobá antes de volver a guardar.")
    } finally {
      setBusy(false)
    }
  }
  const c = cat ? category(cat) : null
  if (review)
    return (
      <Card label="obs-rev">
        <h2 id="obs-rev" ref={heading} tabIndex={-1} className="text-[1.0625rem] font-medium focus:outline-none">
          {initial ? "Confirmá la corrección" : "Confirmá antes de guardar"}
        </h2>
        <div className="mt-3 space-y-2 rounded-2xl bg-care-purple-soft p-4">
          {c && (
            <Tag tone={c.tone} icon={c.icon}>
              {c.label}
              {cat === "symptom" && !initial ? ` · ${nivel}` : ""}
            </Tag>
          )}
          <p className="care-literal">{text.trim()}</p>
          <p className="text-[0.9375rem]">
            {isQuestion ? "Pregunta para la consulta" : when === "unknown" || !day ? "Pasó en una fecha desconocida" : `Pasó ${when === "today" ? "hoy" : when === "yesterday" ? "ayer" : "el"} ${careDate(day)} (solo el día)`}
            {link ? ` · relacionada con «${instructionName(link)}»` : ""}.
          </p>
          {initial && <p className="text-[0.9375rem]">Motivo: {reason.trim()}. La versión anterior queda en la historia.</p>}
        </div>
        <div className="mt-3 space-y-2">
          <Note>Se comparte con quienes cuidan a esta persona. No le avisa al médico: para eso está el resumen para el médico.</Note>
          {link && <Note>Relacionarla con una indicación no cambia ningún registro de seguimiento.</Note>}
        </div>
        {error && <p role="alert" className="mt-3 rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">{error}</p>}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {pending && error ? (
            <button type="button" className="cuidado-btn sm:flex-1" disabled={busy} onClick={() => void save(pending)}>
              Comprobar
            </button>
          ) : (
            <button type="button" className="cuidado-btn sm:flex-1" disabled={busy} onClick={() => void save()}>
              <Check className="h-5 w-5" aria-hidden="true" />
              {busy ? "Guardando…" : "Confirmar y guardar"}
            </button>
          )}
          <button type="button" className="cuidado-btn-outline" disabled={busy} onClick={() => setReview(false)}>
            Volver a editar
          </button>
        </div>
      </Card>
    )
  return (
    <Card>
      <div className="space-y-5">
        <ModeToggle />
        {!fixed && !initial && (
          <Choices
            legend="Qué querés anotar"
            name="obs-tipo"
            hint="«Pregunta» la junta para la próxima consulta; «Nota» es algo para contarle al médico."
            options={CATEGORIES.map((x) => [x.key, x.label] as const)}
            icons={Object.fromEntries(CATEGORIES.map((x) => [x.key, x.icon]))}
            value={cat}
            allowNone={false}
            onChange={(v) => setCat(v as Category)}
          />
        )}
        <div>
          <label className="cuidado-label" htmlFor="obs-texto">
            {isQuestion ? "¿Qué querés preguntar?" : "¿Qué observaste?"}
          </label>
          <textarea ref={field} id="obs-texto" className="cuidado-field" rows={4} maxLength={4000} value={text} placeholder="Escribí lo que observaste…" onChange={(e) => setText(e.target.value)} />
        </div>
        {cat === "symptom" && !initial && niveles && <Choices legend="¿Cómo estuvo?" name="obs-nivel" options={NIVELES} value={nivel} allowNone={false} onChange={(v) => setNivel(v as Nivel)} />}
        {!isQuestion && (
          <div className="space-y-3">
            <Choices legend="¿Cuándo pasó?" name="obs-cuando" options={WHEN} value={when} allowNone={false} onChange={(v) => setWhen(v as When)} />
            {when === "other" && <DateParts id="obs-dia" legend="Día en que pasó" value={other} onChange={setOther} />}
          </div>
        )}
        {active.length > 0 && (
          <Choices
            legend="Relacionada con (opcional)"
            name="obs-rel"
            options={[["", "Ninguna"] as const, ...active.map((i) => [i.id, instructionName(i).slice(0, 60)] as const)]}
            value={related}
            allowNone={false}
            onChange={(v) => setRelated(v ?? "")}
          />
        )}
        {initial && (
          <div>
            <label className="cuidado-label" htmlFor="obs-motivo">
              Motivo de la corrección
            </label>
            <textarea id="obs-motivo" className="cuidado-field" rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" className="cuidado-btn sm:flex-1" onClick={prepare}>
            Revisar
          </button>
          <button type="button" className="cuidado-btn-outline" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </div>
    </Card>
  )
}

/** Detalle de una observación: datos, acciones e historia de versiones. */
export function ObservationDetail({ n, news, instructions, niveles, onBack }: { n: CareNews; news: NewsState; instructions: CareInstruction[] | null; niveles: CircleItemsState | null; onBack: () => void }) {
  const toast = useToast()
  const [detail, setDetail] = useState<NewsDetail | null>(null)
  const [error, setError] = useState("")
  const [mode, setMode] = useState<"correct" | "resolve" | "withdraw" | null>(null)
  const [reason, setReason] = useState("")
  const reasonField = useRef<HTMLTextAreaElement>(null)
  // Retirar pide un motivo: el foco va a ese campo.
  useEffect(() => {
    if (mode === "withdraw") reasonField.current?.focus()
  }, [mode])
  const [busy, setBusy] = useState(false)
  const c = n.current.content
  const { read } = news
  useEffect(() => {
    let live = true
    read(n.id)
      .then((d) => live && (setDetail(d), setError("")))
      .catch((e) => live && setError((e as Error).message))
    return () => {
      live = false
    }
  }, [n.id, n.current.version, read])
  async function send(command: NewsCommand, done: string) {
    setBusy(true)
    try {
      await news.send(command)
      toast(done)
      setMode(null)
      setReason("")
      await news.reload()
      if (command.action === "withdraw") onBack()
    } catch (e) {
      setError(e instanceof CareRequestError && e.status === 409 ? "Otra persona cambió esta observación. Volvé al Diario y abrila de nuevo antes de seguir." : (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const base = { operationId: crypto.randomUUID(), newsId: n.id, expectedVersion: n.current.version }
  const resolved = c.questionState === "resolved"
  const rel = c.instructionId ? instructions?.find((i) => i.id === c.instructionId) : null
  const fact = c.precision === "unknown" ? "Desconocida" : c.precision === "day" ? `${careDate(c.date)} (solo el día)` : careDateTime(c.at, c.zone ?? undefined)
  if (mode === "correct") return <ObservationForm news={news} instructions={instructions} initial={n} onDone={() => setMode(null)} onCancel={() => setMode(null)} />
  return (
    <>
      <Card>
        <div className="flex flex-wrap gap-2">
          <ObsTag n={n} nivel={nivelOf(niveles, n.id)} />
        </div>
        <p className="care-literal mt-3 text-[1.125rem]">{c.text}</p>
        <div className="mt-4">
          <Dl
            rows={[
              ["Fecha del hecho", fact],
              ["Cargó", `${n.creator.name} · ${careDateTime(n.creator.at)}`],
              ["Versión", String(n.current.version)],
              ["Relacionada con", rel ? instructionName(rel) : c.instructionId ? "Una indicación" : "Ninguna"],
            ]}
          />
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        {mode === null && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-care-line pt-4">
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => setMode("correct")}>
              <Pencil className="h-5 w-5" aria-hidden="true" />
              Corregir
            </button>
            {c.category === "question" && (
              <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => setMode("resolve")}>
                <Check className="h-5 w-5" aria-hidden="true" />
                {resolved ? "Volver a pendiente" : "Marcar resuelta"}
              </button>
            )}
            <button type="button" className={`cuidado-btn-ghost ${btnSm} !text-care-danger-ink`} onClick={() => setMode("withdraw")}>
              <Trash2 className="h-5 w-5" aria-hidden="true" />
              Retirar
            </button>
          </div>
        )}
        {mode === "resolve" && (
          <div role="group" aria-label="Cambiar estado de la pregunta" className="mt-4 space-y-3 rounded-2xl bg-care-purple-soft p-4">
            <p>{resolved ? "¿Volver a dejar la pregunta como pendiente?" : "¿Marcar la pregunta como resuelta según declaración familiar? No es una respuesta médica verificada."}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy} onClick={() => void send({ ...base, action: "correct", content: { ...c, questionState: resolved ? "pending" : "resolved" }, reason: resolved ? "Pregunta vuelta a pendiente según declaración familiar" : "Pregunta marcada como resuelta según declaración familiar" }, resolved ? "Pregunta pendiente" : "Pregunta resuelta")}>
                Confirmar
              </button>
              <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setMode(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
        {mode === "withdraw" && (
          <div role="group" aria-label="Retirar observación" className="mt-4 space-y-3 rounded-2xl bg-care-danger-soft p-4">
            <div>
              <label className="cuidado-label" htmlFor="obs-retiro">
                Motivo del retiro
              </label>
              <textarea ref={reasonField} id="obs-retiro" className="cuidado-field" rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <p className="text-[0.9375rem]">Deja de verse en el Diario. Las publicaciones anteriores conservan su contenido; la historia queda guardada.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy || !reason.trim()} onClick={() => void send({ ...base, action: "withdraw", content: null, reason: reason.trim() }, "Observación retirada")}>
                Confirmar retiro
              </button>
              <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setMode(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
        <div className="mt-3">
          <Note>«Marcar resuelta» es una declaración de la familia: no es una respuesta médica verificada.</Note>
        </div>
      </Card>
      <Card label="obs-hist">
        <CardTitle id="obs-hist" icon={History}>
          Historia
        </CardTitle>
        {!detail && !error && <div className="cuidado-skel mt-3 h-12" aria-hidden="true" />}
        {detail && (
          <ol className="mt-3 space-y-3">
            {detail.history.map((r) => (
              <li key={r.version} className="flex items-start gap-3">
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-care-purple" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block font-medium">
                    Versión {r.version} · {r.withdrawn ? `retirada: ${r.reason ?? ""}` : category(r.content.category).label + (r.content.questionState ? ` · ${r.content.questionState === "resolved" ? "resuelta" : "pendiente"}` : "")}
                  </span>
                  <span className="block text-[0.9375rem] text-care-muted">
                    {r.author.name} · {careDateTime(r.author.at)}
                  </span>
                  {!r.withdrawn && <span className="care-literal block text-[0.9375rem]">{r.content.text}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="mt-3">
          <Note>Corregir o retirar conserva las versiones anteriores.</Note>
        </div>
      </Card>
    </>
  )
}
