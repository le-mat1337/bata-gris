"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { emptyNews, newsListSchema, type CareNews, type NewsCommand, type NewsContent } from "@/lib/care/news"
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
  return { items, error, reload, send }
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

export function NewsCard({ n, last }: { n: CareNews; last?: boolean }) {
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
    </div>
  )
}

/* Formulario «¿Qué observaste?» (d-form 1980): opciones, texto y Guardar/Cancelar, con confirmación breve. */
export function NewsForm({
  news,
  categories = DIARY_TAGS.map((t) => t.key),
  fixed,
  title = "¿Qué observaste?",
  placeholder = "Escribí lo que observaste...",
  white = true,
  levels,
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
  onDone: () => void
}) {
  const [nivel, setNivel] = useState<Nivel>("bien")
  const toast = useToast()
  const [category, setCategory] = useState<NewsContent["category"] | null>(fixed ?? null)
  const [text, setText] = useState("")
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [pending, setPending] = useState<NewsCommand | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    field.current?.focus()
  }, [])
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
    setError("")
    setReview(true)
  }
  async function save(command?: NewsCommand) {
    const cmd: NewsCommand = command ?? {
      operationId: crypto.randomUUID(),
      newsId: crypto.randomUUID(),
      expectedVersion: 0,
      action: "create",
      content: { ...emptyNews(), category: category!, text: text.trim(), questionState: category === "question" ? "pending" : null },
      reason: null,
    }
    setPending(cmd)
    setBusy(true)
    try {
      await news.send(cmd)
      if (levels) await levels(cmd.newsId, nivel).catch(() => toast("La observación se guardó, pero no el nivel. Reintentá."))
      setPending(null)
      toast("Observación guardada")
      await news.reload()
      onDone()
    } catch (e) {
      if (e instanceof CareRequestError && e.status >= 400 && e.status < 500) {
        setPending(null)
        setReview(false)
      }
      setError(e instanceof Error ? e.message : "Resultado incierto. Comprobá antes de volver a guardar.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={white ? "card" : "card c-dark"}>
      <div style={css("font-size:1rem;font-weight:500;margin-bottom:10px")}>{title}</div>
      {!fixed && (
        <div className="opts" style={css("margin-bottom:10px")} role="group" aria-label="Tipo de observación">
          {categories.map((key) => {
            const t = DIARY_TAGS.find((x) => x.key === key)
            return (
              <button type="button" key={key} className={`opt${category === key ? " sel" : ""}`} aria-pressed={category === key} disabled={review || busy} onClick={() => setCategory(key)}>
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
      {levels && (
        <div style={css("display:flex;gap:6px;margin-top:8px;flex-wrap:wrap")} role="radiogroup" aria-label="Cómo estuvo">
          {NIVELES.map(([k, l]) => (
            <button type="button" key={k} role="radio" aria-checked={nivel === k} className={`opt${nivel === k ? " sel" : ""}`} disabled={review || busy} onClick={() => setNivel(k)}>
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
            <div className="at" style={css("color:var(--blue-t)")}>Confirmá antes de guardar</div>
            <div className="as">Se comparte con quienes cuidan a esta persona. No le avisa al médico.</div>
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
