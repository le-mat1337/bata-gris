"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { emptyNews, newsDetailSchema, newsListSchema, type CareNews, type NewsCommand, type NewsContent, type NewsDetail as NewsDetailRecord } from "@/lib/care/news"
import type { CareInstruction } from "@/lib/care/instructions"
import { dayInZone, shiftDay } from "@/lib/care/follow-up"
import { careDate, careDateTime } from "@/lib/care/datetime"
import { instructionTitle } from "../instruction-summary"
import { CareRequestError, useCareIO } from "../use-care-io"
import { css } from "./css"
import { useToast } from "./shell"

/* Novedades de CU-04 con la presentación del diario del prototipo (dNueva/dGuardar/dRenderLista). */
export function useNews(patient: CarePatientSummary, enabled: boolean, onDenied: () => void, query = "") {
  const io = useCareIO(`/api/care/circles/${patient.circleId}`, enabled, onDenied)
  const [items, setItems] = useState<CareNews[] | null>(null)
  const [error, setError] = useState("")
  const epoch = useRef(0)
  const reload = useCallback(async () => {
    const token = ++epoch.current
    try {
      const all: CareNews[] = []
      let cursor: string | null = null
      do {
        const page = newsListSchema.parse(await io(`/news?${query}${cursor ? `${query ? "&" : ""}cursor=${cursor}` : ""}`))
        all.push(...page.items)
        cursor = page.next
      } while (cursor && all.length < 200)
      if (token === epoch.current) {
        setItems(all)
        setError("")
      }
    } catch (e) {
      if (token === epoch.current && !(e instanceof CareRequestError && e.status === 0)) setError((e as Error).message || "No pudimos consultar.")
    }
  }, [io, query])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(() => reload())
  }, [enabled, reload])
  const send = useCallback((command: NewsCommand) => io("/news", command), [io])
  const read = useCallback(async (id: string) => newsDetailSchema.parse(await io(`/news?id=${id}`)), [io])
  return { items, error, reload, send, read }
}
export type NewsState = ReturnType<typeof useNews>

// fechaTxt del prototipo: «hoy 08:15», «ayer 13:00», «lun 10:00».
export function whenText(n: CareNews) {
  const c = n.current.content
  if (c.precision === "day" && c.date) {
    const d = new Date(c.date + "T12:00:00")
    return relativeDay(d)
  }
  const at = new Date(c.precision === "instant" && c.at ? c.at : n.creator.at)
  const hm = at.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })
  return `${relativeDay(at)} ${hm}`
}
function relativeDay(d: Date) {
  const today = new Date()
  const key = (x: Date) => x.toLocaleDateString("en-CA")
  const y = new Date(today)
  y.setDate(today.getDate() - 1)
  if (key(d) === key(today)) return "hoy"
  if (key(d) === key(y)) return "ayer"
  const diff = (today.getTime() - d.getTime()) / 86400000
  if (diff < 7 && diff > 0) return d.toLocaleDateString("es-AR", { weekday: "short" }).replace(".", "")
  return d.toLocaleDateString("es-AR", { day: "numeric", month: "short" }).replace(".", "")
}

export type Nivel = "leve" | "moderado" | "grave" | "bien"
export const NIVELES: [Nivel, string][] = [
  ["leve", "leve"],
  ["moderado", "moderado"],
  ["grave", "grave"],
  ["bien", "bien 🙂"],
]
// pill del prototipo según nivel (guardarSintoma 4048).
export const NIVEL_PILL: Record<Nivel, string> = { grave: "pill-r", moderado: "pill-w", leve: "pill-m", bien: "pill-ok" }

// Las cuatro opciones de dTag del prototipo y sus etiquetas de lista (dt-s, dt-c, dt-p, dt-q).
export const DIARY_TAGS: { key: NewsContent["category"]; label: string; cls: string }[] = [
  { key: "symptom", label: "síntoma", cls: "dt-s" },
  { key: "behavior", label: "conducta", cls: "dt-c" },
  { key: "positive", label: "positivo", cls: "dt-p" },
  { key: "question", label: "pregunta", cls: "dt-q" },
]
const TAG = { symptom: ["síntoma", "dt-s"], behavior: ["conducta", "dt-c"], difficulty: ["dificultad", "dt-c"], positive: ["positivo", "dt-p"], question: ["pregunta", "dt-q"], general: ["nota", "dt-q"] } as const

export function NewsCard({ n, last, news, instructions }: { n: CareNews; last?: boolean; news?: NewsState; instructions?: CareInstruction[] | null }) {
  const [label, cls] = TAG[n.current.content.category]
  return (
    <div className="card" style={css(`margin-bottom:${last ? "12px" : "8px"}`)}>
      <span className={`dtag ${cls}`}>{label}</span>
      <div className="care-literal" style={css("font-size:0.9375rem;line-height:1.45;margin:0 0 5px;color:rgba(20,15,35,.75)")}>
        {n.current.content.text}
      </div>
      <div style={css("font-size:0.75rem;color:var(--muted)")}>
        {whenText(n)}
        {n.creator.name ? ` · ${n.creator.name}` : ""}
        {n.current.content.questionState === "resolved" ? " · resuelta" : ""}
      </div>
      {news && <NewsDetail n={n} news={news} instructions={instructions} />}
    </div>
  )
}

// Zona de referencia de «hoy/ayer» para fechas de hechos: la misma por defecto que las organizaciones.
const NEWS_ZONE = "America/Argentina/Tucuman"
const CATEGORY_LABEL: Record<NewsContent["category"], string> = { symptom: "síntoma", behavior: "conducta", difficulty: "dificultad", positive: "positivo", question: "pregunta", general: "nota" }
function factText(c: NewsContent) {
  return c.precision === "unknown" ? "desconocida" : c.precision === "day" ? `${careDate(c.date)} (solo el día)` : careDateTime(c.at, c.zone ?? undefined)
}

/* «ver detalle» de una observación (CU-04): historia, corregir, resolver y retirar, como «ver detalle» de medicación. */
export function NewsDetail({ n, news, instructions }: { n: CareNews; news: NewsState; instructions?: CareInstruction[] | null }) {
  const toast = useToast()
  const [detail, setDetail] = useState<NewsDetailRecord | null>(null)
  const [error, setError] = useState("")
  const [mode, setMode] = useState<"correct" | "resolve" | "withdraw" | null>(null)
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const c = n.current.content
  async function load() {
    try {
      setDetail(await news.read(n.id))
      setError("")
    } catch (e) {
      setError((e as Error).message)
    }
  }
  async function send(command: NewsCommand, done: string) {
    setBusy(true)
    try {
      await news.send(command)
      toast(done)
      setMode(null)
      setReason("")
      await news.reload()
      await load()
    } catch (e) {
      setError(e instanceof CareRequestError && e.status === 409 ? "Otra persona cambió esta observación. Actualizá la lista y volvé a abrirla antes de seguir." : (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const base = { operationId: crypto.randomUUID(), newsId: n.id, expectedVersion: n.current.version }
  const resolved = c.questionState === "resolved"
  return (
    <details
      className="proto-detail"
      style={css("margin-top:8px;font-size:0.75rem;color:var(--muted)")}
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open && !detail) void load()
      }}
    >
      <summary style={css("cursor:pointer;color:var(--muted2)")}>ver detalle</summary>
      <div style={css("margin-top:6px;line-height:1.5")}>
        <div>
          Cargó {n.creator.name} · {careDateTime(n.creator.at)} · versión {n.current.version}
        </div>
        <div>Fecha del hecho: {factText(c)}</div>
        {c.instructionId && <div>Relacionada con: {instructions?.find((i) => i.id === c.instructionId) ? instructionTitle(instructions.find((i) => i.id === c.instructionId)!.current.content) : "una indicación"}</div>}
        {error && <div role="alert" style={css("color:var(--rose-t)")}>{error}</div>}
        {mode === null && (
          <div style={css("display:flex;gap:10px;flex-wrap:wrap;margin-top:6px")}>
            <button type="button" onClick={() => setMode("correct")} style={css("background:none;border:none;padding:0;color:var(--purple-t);text-decoration:underline;cursor:pointer;font-size:0.75rem")}>
              corregir
            </button>
            {c.category === "question" && (
              <button type="button" onClick={() => setMode("resolve")} style={css("background:none;border:none;padding:0;color:var(--purple-t);text-decoration:underline;cursor:pointer;font-size:0.75rem")}>
                {resolved ? "volver a pendiente" : "marcar resuelta"}
              </button>
            )}
            <button type="button" onClick={() => setMode("withdraw")} style={css("background:none;border:none;padding:0;color:var(--rose-t);text-decoration:underline;cursor:pointer;font-size:0.75rem")}>
              retirar
            </button>
          </div>
        )}
        {mode === "correct" && (
          <div style={css("margin-top:8px")}>
            <NewsForm news={news} initial={n} instructions={instructions} title="Corregir observación" onDone={() => { setMode(null); void load() }} />
          </div>
        )}
        {mode === "resolve" && (
          <div role="group" aria-label="Cambiar estado de la pregunta" style={css("margin-top:8px")}>
            {resolved ? "¿Volver a dejar la pregunta como pendiente?" : "¿Marcar la pregunta como resuelta según declaración familiar? No es una respuesta médica verificada."}
            <div style={css("display:flex;gap:8px;margin-top:6px")}>
              <button type="button" className="pill-ok" disabled={busy} style={css("border:none;cursor:pointer")} onClick={() => void send({ ...base, action: "correct", content: { ...c, questionState: resolved ? "pending" : "resolved" }, reason: resolved ? "Pregunta vuelta a pendiente según declaración familiar" : "Pregunta marcada como resuelta según declaración familiar" }, resolved ? "Pregunta pendiente" : "Pregunta resuelta")}>
                Confirmar
              </button>
              <button type="button" className="pill-m" disabled={busy} style={css("border:none;cursor:pointer")} onClick={() => setMode(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
        {mode === "withdraw" && (
          <div role="group" aria-label="Retirar observación" style={css("margin-top:8px")}>
            <label>
              Motivo del retiro
              <textarea className="inp" value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} style={css("width:100%;height:60px;margin-top:4px")} />
            </label>
            Las publicaciones anteriores conservan su contenido; la historia queda guardada.
            <div style={css("display:flex;gap:8px;margin-top:6px")}>
              <button type="button" className="pill-r" disabled={busy || !reason.trim()} style={css("border:none;cursor:pointer")} onClick={() => void send({ ...base, action: "withdraw", content: null, reason: reason.trim() }, "Observación retirada")}>
                Confirmar retiro
              </button>
              <button type="button" className="pill-m" disabled={busy} style={css("border:none;cursor:pointer")} onClick={() => setMode(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
        {detail && (
          <details style={css("margin-top:6px")}>
            <summary style={css("cursor:pointer")}>Historia de versiones ({detail.history.length})</summary>
            {detail.history.map((r) => (
              <div key={r.version} style={css("margin-top:4px;padding-left:8px;border-left:2px solid var(--border)")}>
                Versión {r.version} · {r.author.name} · {careDateTime(r.author.at)}
                {r.withdrawn ? ` · retirada: ${r.reason ?? ""}` : ` · ${CATEGORY_LABEL[r.content.category]}${r.content.questionState ? ` · ${r.content.questionState === "resolved" ? "resuelta" : "pendiente"}` : ""}`}
                {!r.withdrawn && <div className="care-literal">{r.content.text}</div>}
              </div>
            ))}
          </details>
        )}
      </div>
    </details>
  )
}

type When = "today" | "yesterday" | "other" | "unknown"
function whenOf(c: NewsContent | undefined, today: string): When {
  if (!c || c.precision === "unknown") return c ? "unknown" : "today"
  if (c.date === today) return "today"
  if (c.date === shiftDay(today, -1)) return "yesterday"
  return "other"
}
const WHEN: [When, string][] = [
  ["today", "hoy"],
  ["yesterday", "ayer"],
  ["other", "otro día"],
  ["unknown", "no sé"],
]

/* Formulario «¿Qué observaste?» (d-form 1980): opciones, texto y Guardar/Cancelar, con confirmación breve.
   Con `initial` corrige una observación existente (misma versión esperada). */
export function NewsForm({
  news,
  categories = DIARY_TAGS.map((t) => t.key),
  fixed,
  title = "¿Qué observaste?",
  placeholder = "Escribí lo que observaste...",
  white = true,
  levels,
  initial,
  instructions,
  onDone,
}: {
  news: NewsState
  categories?: NewsContent["category"][]
  fixed?: NewsContent["category"]
  title?: string
  placeholder?: string
  white?: boolean
  // Niveles de «Registrar síntomas de hoy» (setNivel 1924): se guardan como complemento de la novedad.
  levels?: (newsId: string, nivel: Nivel) => Promise<void>
  initial?: CareNews
  instructions?: CareInstruction[] | null
  onDone: () => void
}) {
  const today = dayInZone(NEWS_ZONE)
  const start = initial?.current.content
  const [nivel, setNivel] = useState<Nivel>("bien")
  const toast = useToast()
  const [category, setCategory] = useState<NewsContent["category"] | null>(start?.category ?? fixed ?? null)
  const [text, setText] = useState(start?.text ?? "")
  const [when, setWhen] = useState<When>(whenOf(start, today))
  const [other, setOther] = useState(start?.precision === "day" && start.date ? start.date : "")
  const [related, setRelated] = useState(start?.instructionId ?? "")
  const [reason, setReason] = useState("")
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [pending, setPending] = useState<NewsCommand | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    field.current?.focus()
  }, [])
  const isQuestion = category === "question"
  const active = (instructions ?? []).filter((i) => i.current.state === "active")
  const day = when === "today" ? today : when === "yesterday" ? shiftDay(today, -1) : when === "other" ? other : null
  function prepare() {
    if (!text.trim()) {
      setError("Escribí lo que observaste.")
      field.current?.focus()
      return
    }
    if (!category) {
      setError("Elegí qué tipo de observación es.")
      return
    }
    if (initial && !reason.trim()) {
      setError("Contá el motivo de la corrección.")
      return
    }
    if (!isQuestion && when === "other" && (!other || other > today)) {
      setError("Elegí el día en que pasó (no puede ser futuro).")
      return
    }
    setError("")
    setReview(true)
  }
  function content(): NewsContent {
    const link = active.find((i) => i.id === related)
    return {
      ...(start ?? emptyNews()),
      category: category!,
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
      if (levels && !initial) await levels(cmd.newsId, nivel).catch(() => toast("La observación se guardó, pero no el nivel. Reintentá.", "error"))
      setPending(null)
      toast(initial ? "Observación corregida" : "Observación guardada")
      await news.reload()
      onDone()
    } catch (e) {
      if (e instanceof CareRequestError && e.status >= 400 && e.status < 500) {
        setPending(null)
        setReview(false)
      }
      setError(
        e instanceof CareRequestError && e.status === 409
          ? "Otra persona cambió esta observación. Cerrá, actualizá la lista y volvé a corregirla."
          : e instanceof Error
            ? e.message
            : "Resultado incierto. Comprobá antes de volver a guardar.",
      )
    } finally {
      setBusy(false)
    }
  }
  const chip = (on: boolean) => `opt${on ? " sel" : ""}`
  return (
    <div className={white ? "card" : "card c-dark"}>
      <div style={css("font-size:1rem;font-weight:500;margin-bottom:10px")}>{title}</div>
      {!fixed && (
        <div className="opts" style={css("margin-bottom:10px")} role="group" aria-label="Tipo de observación">
          {categories.map((key) => {
            const t = DIARY_TAGS.find((x) => x.key === key)
            return (
              <button type="button" key={key} className={chip(category === key)} aria-pressed={category === key} disabled={review || busy} onClick={() => setCategory(key)}>
                {t?.label ?? key}
              </button>
            )
          })}
        </div>
      )}
      <textarea
        ref={field}
        id="d-txt"
        aria-label={placeholder}
        placeholder={placeholder}
        value={text}
        maxLength={4000}
        disabled={review || busy}
        onChange={(e) => setText(e.target.value)}
        style={css(
          "width:100%;height:76px;padding:10px;border-radius:var(--rs);border:1px solid rgba(20,15,35,.1);font-family:'DM Sans',sans-serif;font-size:0.9375rem;resize:none;background:#F5F2FA;color:var(--text);outline:none",
        )}
      />
      {!isQuestion && (
        <div style={css("margin-top:8px")}>
          <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:4px")}>¿Cuándo pasó?</div>
          <div style={css("display:flex;gap:6px;flex-wrap:wrap")} role="radiogroup" aria-label="¿Cuándo pasó?">
            {WHEN.map(([k, l]) => (
              <button type="button" key={k} role="radio" aria-checked={when === k} className={chip(when === k)} disabled={review || busy} onClick={() => setWhen(k)}>
                {l}
              </button>
            ))}
          </div>
          {when === "other" && (
            <input className="inp" type="date" aria-label="Día en que pasó" min="1900-01-01" max={today} value={other} disabled={review || busy} onChange={(e) => setOther(e.target.value)} style={css("margin-top:6px")} />
          )}
        </div>
      )}
      {active.length > 0 && (
        <label style={css("display:block;margin-top:8px;font-size:0.8125rem;color:var(--muted)")}>
          Relacionada con (opcional)
          <select className="inp" value={related} disabled={review || busy} onChange={(e) => setRelated(e.target.value)} style={css("margin-top:4px")}>
            <option value="">Ninguna</option>
            {active.map((i) => (
              <option key={i.id} value={i.id}>
                {instructionTitle(i.current.content)}
                {i.current.content.kind === "general" && i.current.content.receivedText ? ` · ${i.current.content.receivedText.slice(0, 40)}` : ""}
              </option>
            ))}
          </select>
          {related && <span style={css("display:block;margin-top:2px")}>Este vínculo no cambia ninguna marca de seguimiento.</span>}
        </label>
      )}
      {initial && (
        <label style={css("display:block;margin-top:8px;font-size:0.8125rem;color:var(--muted)")}>
          Motivo de la corrección
          <textarea className="inp" value={reason} maxLength={1000} disabled={review || busy} onChange={(e) => setReason(e.target.value)} style={css("width:100%;height:56px;margin-top:4px")} />
        </label>
      )}
      {levels && !initial && (
        <div style={css("display:flex;gap:6px;margin-top:8px;flex-wrap:wrap")} role="radiogroup" aria-label="Cómo estuvo">
          {NIVELES.map(([k, l]) => (
            <button type="button" key={k} role="radio" aria-checked={nivel === k} className={chip(nivel === k)} disabled={review || busy} onClick={() => setNivel(k)}>
              {l}
            </button>
          ))}
        </div>
      )}
      {error && (
        <div className="abar a-rose" role="alert" style={css("margin-top:8px")}>
          <div className="as">{error}</div>
        </div>
      )}
      {review && !error && (
        <div className="abar a-blue" style={css("margin-top:8px")}>
          <div>
            <div className="at" style={css("color:var(--blue-t)")}>{initial ? "Confirmá la corrección" : "Confirmá antes de guardar"}</div>
            <div className="as">
              {isQuestion ? "Pregunta" : `Pasó: ${when === "unknown" ? "fecha desconocida" : `${careDate(day)} (solo el día)`}`}. Se comparte con quienes cuidan a esta persona. No le avisa al médico.
              {initial ? " La versión anterior queda en la historia." : ""}
            </div>
          </div>
        </div>
      )}
      <div className="g2" style={css("margin-top:10px")}>
        {pending && error ? (
          <button type="button" className="btn b-grad" disabled={busy} onClick={() => void save(pending)}>
            Comprobar
          </button>
        ) : review ? (
          <button type="button" className="btn b-grad" disabled={busy} onClick={() => void save()}>
            {busy ? "Guardando…" : "Confirmar"}
          </button>
        ) : (
          <button type="button" className="btn b-grad" onClick={prepare}>
            Guardar
          </button>
        )}
        <button type="button" className="btn b-out" disabled={busy} onClick={() => (review ? setReview(false) : onDone())}>
          {review ? "Corregir" : "Cancelar"}
        </button>
      </div>
    </div>
  )
}
