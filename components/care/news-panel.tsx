"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  newsCategories,
  emptyNews,
  newsWhen,
  newsListSchema,
  newsDetailSchema,
  type CareNews,
  type NewsDetail,
  type NewsContent,
  type NewsCommand,
} from "@/lib/care/news"
import {
  instructionListSchema,
  type CareInstruction,
} from "@/lib/care/instructions"
import {
  followListSchema,
  followReadSchema,
  type Schedule,
  type Occasion,
} from "@/lib/care/follow-up"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { CareRequestError, useCareIO } from "./use-care-io"
import type { AssistReference } from "@/lib/care/assistance"
import { newsSpeech } from "@/lib/care/assistance-presentation"
import { CareReader, CareMessageAudio } from "./care-reader"
import { CareFieldGuide, type GuidedField } from "./field-guide"
import { useCareAssistance } from "./assistance-provider"
import { CareProvenance } from "./provenance"
export function CareNewsPanel({
  patient,
  enabled,
  onDenied,
}: {
  patient: CarePatientSummary
  enabled: boolean
  onDenied: () => void
}) {
  const base = `/api/care/circles/${patient.circleId}`,
    io = useCareIO(base, enabled, onDenied)
  const assistance = useCareAssistance()
  const [evidence,setEvidence] = useState<AssistReference[]>([]), [reviewed,setReviewed] = useState(false)
  const [items, setItems] = useState<CareNews[]>([]),
    [next, setNext] = useState<string | null>(null),
    [loaded, setLoaded] = useState(false)
  const [filter, setFilter] = useState(""),
    [editor, setEditor] = useState<{
      id: string
      version: number
      content: NewsContent
    } | null>(null),
    [detail, setDetail] = useState<NewsDetail | null>(null)
  const [reason, setReason] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState<NewsCommand | null>(null)
  const [withdraw, setWithdraw] = useState(false),
    [instructions, setInstructions] = useState<CareInstruction[]>([]),
    [schedules, setSchedules] = useState<Schedule[]>([]),
    [occasions, setOccasions] = useState<Occasion[]>([])
  const addButton = useRef<HTMLButtonElement>(null),
    wasEditing = useRef(false)
  const lock = useRef(false),
    field = useRef<HTMLTextAreaElement>(null),
    reasonField = useRef<HTMLTextAreaElement>(null),
    listEpoch = useRef(0),
    linkEpoch = useRef(0)
  const reload = useCallback(
    async (more?: string) => {
      const token = ++listEpoch.current
      try {
        const result = newsListSchema.parse(
          await io(`/news?${filter}${more ? `&cursor=${more}` : ""}`),
        )
        if (token === listEpoch.current) {
          setItems((p) => (more ? [...p, ...result.items] : result.items))
          setNext(result.next)
          setLoaded(true)
        }
      } catch (e) {
        if (token === listEpoch.current) {
          setLoaded(false)
          setMessage(e instanceof Error ? e.message : "No pudimos consultar.")
        }
      }
    },
    [io, filter],
  )
  useEffect(() => {
    if (enabled) void Promise.resolve().then(() => reload())
  }, [enabled, reload])
  const editorId = editor?.id
  useEffect(() => {
    if (editorId) (withdraw ? reasonField : field).current?.focus()
    else if (wasEditing.current) addButton.current?.focus()
    wasEditing.current = Boolean(editorId)
  }, [editorId, withdraw]) // focus only when opening, never on polling
  async function open(n?: CareNews) {
    setEvidence([]);setReviewed(false)
    setMessage("")
    setDetail(null)
    setReason("")
    setWithdraw(false)
    setOccasions([])
    setEditor({
      id: n?.id || crypto.randomUUID(),
      version: n?.current.version || 0,
      content: n?.current.content || emptyNews(),
    })
    try {
      const [ins, plans] = await Promise.all([
        io("/instructions"),
        (async () => {
          let cursor: string | null = null
          const all: Schedule[] = []
          do {
            const page = followListSchema.parse(
              await io(`/follow-up${cursor ? `?cursor=${cursor}` : ""}`),
            )
            all.push(...page.schedules)
            cursor = page.next
            if (all.length > 1000)
              throw Error(
                "Hay demasiadas programaciones para vincular desde este formulario.",
              )
          } while (cursor)
          return all
        })(),
      ])
      setInstructions(instructionListSchema.parse(ins).instructions)
      setSchedules(plans)
    } catch {
      setMessage(
        "No pudimos cargar los vínculos opcionales. Podés escribir la novedad sin vincularla.",
      )
    }
  }
  function change(values: Partial<NewsContent>) {
    setReviewed(false)
    setEditor((e) =>
      e ? { ...e, content: { ...e.content, ...values } } : null,
    )
  }
  async function send(command: NewsCommand) {
    if (lock.current || !enabled) return
    lock.current = true
    setBusy(true)
    setUncertain(command)
    setMessage("")
    try {
      if (evidence.length && assistance) {
        const response=await assistance.request("",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({target:"news",command,evidence})})
        const data=await response.json()
        if(!response.ok) throw new CareRequestError(data.error,response.status)
      } else await io("/news", command)
      setUncertain(null)
      setEditor(null)
      setWithdraw(false)
      setDetail(null)
      setMessage(
        command.action === "withdraw"
          ? "Novedad retirada. Las publicaciones anteriores conservan su contenido; revisalas en Preparar consulta."
          : "Novedad guardada.",
      )
      await reload()
    } catch (e) {
      if (e instanceof CareRequestError && e.status >= 400 && e.status < 500)
        setUncertain(null)
      setMessage(
        e instanceof Error
          ? e.message
          : "Resultado incierto. Comprobá el mismo pedido.",
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function history(n: CareNews) {
    try {
      setDetail(newsDetailSchema.parse(await io(`/news?id=${n.id}`)))
    } catch {
      setMessage("No pudimos consultar la historia.")
    }
  }
  const c = editor?.content,
    disabled = !enabled || busy || Boolean(uncertain)
  const guide: GuidedField[] = c ? [
    {id:"text",label:"Relato o pregunta",value:c.text,set:v=>change({text:v}),max:4000,required:true},
    {id:"category",label:"Categoría declarada",value:c.category,set:v=>change({category:v as NewsContent["category"],questionState:v==="question"?"pending":null}),options:Object.entries(newsCategories).map(([value,label])=>({value,label})),required:true},
    {id:"precision",label:"Cuándo ocurrió",value:c.precision,set:v=>change({precision:v as NewsContent["precision"],date:null,at:null,zone:null}),options:[{value:"unknown",label:"No conozco la fecha"},{value:"day",label:"Conozco solo el día"},{value:"instant",label:"Conozco fecha y hora con zona"}],required:true},
    {id:"date",label:"Día del hecho",value:c.date || "",set:v=>change({date:v || null,precision:v?"day":"unknown",at:null,zone:v?(c.zone || "America/Argentina/Tucuman"):null}),type:"date",help:"Una fecha relativa se resuelve con reloj del servidor y zona explícita, y se confirma antes de aplicar."},
    {id:"zone",label:"Zona del hecho y de fechas relativas",value:c.zone || "America/Argentina/Tucuman",set:v=>change({zone:v || null}),options:[{value:"America/Argentina/Tucuman",label:"Argentina · Tucumán"},{value:"America/Mexico_City",label:"México · Ciudad de México"},{value:"Europe/Madrid",label:"España · Madrid"},{value:"UTC",label:"UTC"}]},
    ...(c.precision==="instant"?[{id:"at",label:"Instante con offset",value:c.at || "",set:(v:string)=>change({at:v || null}),help:"Fecha ISO con hora y offset explícito. Si no lo conocés, elegí solo el día."}]:[]),
    ...(c.category==="question"?[{id:"questionState",label:"Estado de la pregunta",value:c.questionState || "pending",set:(v:string)=>change({questionState:v as "pending"|"resolved"}),options:[{value:"pending",label:"Pendiente"},{value:"resolved",label:"Resuelta según declaración"}],required:true}]:[]),
    ...(editor?.version?[{id:"reason",label:"Motivo del cambio",value:reason,set:(v:string)=>{setReason(v);setReviewed(false)},max:1000,required:true}]:[]),
  ] : []
  return (
    <section
      className="care-news"
      id="novedades"
      aria-label="Novedades compartidas"
    >
      <h2 className="care-section-heading">Observaciones y preguntas</h2>
      <p className="care-note">
        Sobre {patient.name} · {patient.hospitalName}. Compartidas con las
        personas autorizadas de este círculo. Registrar no notifica al médico.
      </p>
      {!editor && (
        <button
          ref={addButton}
          className="care-btn"
          disabled={disabled}
          onClick={() => void open()}
        >
          + Agregar nueva observación
        </button>
      )}
      {message && (
        <p className="care-alert" role="status">
          {message}
        </p>
      )}
      <CareMessageAudio text={message}/>
      {uncertain && (
        <button
          className="care-btn care-btn-outline"
          disabled={busy || !enabled}
          onClick={() => void send(uncertain)}
        >
          Comprobar el mismo pedido
        </button>
      )}
      {editor && c && (
        <form
          className="care-news-form care-card"
          onSubmit={(e) => {
            e.preventDefault()
            if (evidence.length && !reviewed) return
            void send({
              operationId: crypto.randomUUID(),
              newsId: editor.id,
              expectedVersion: editor.version,
              action: withdraw
                ? "withdraw"
                : editor.version
                  ? "correct"
                  : "create",
              content: withdraw ? null : c,
              reason: editor.version ? reason : null,
            })
          }}
        >
          <h3>
            {withdraw
              ? "Retirar novedad"
              : editor.version
                ? `Corregir versión ${editor.version}`
                : "¿Qué observaste?"}
          </h3>
          <fieldset disabled={disabled}>
            <CareFieldGuide form="news" draftId={editor.id} fields={withdraw ? guide.filter(f=>f.id==="reason") : guide} revisionKey={JSON.stringify({editor,reason})} zone={c.zone || "America/Argentina/Tucuman"} disabled={disabled} onEvidence={r=>setEvidence(v=>[...v.filter(x=>x.operationId!==r.operationId),r])}/>
            <CareReader label="Escuchar novedad antes de guardar" sections={[{title:"Paciente y acción",lines:[`${patient.name}. ${patient.hospitalName}.`,withdraw?"Retirar la novedad conserva su historia.":"Guardar comparte esta novedad con el círculo; no notifica al médico."]},...newsSpeech(c),...(reason?[{title:"Motivo del cambio",lines:[reason]}]:[])]} enabled={!disabled}/>
            {!withdraw && (
              <>
                <div
                  className="care-news-tags"
                  role="group"
                  aria-label="Categoría"
                >
                  {Object.entries(newsCategories).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`care-news-tag tag-${key}`}
                      aria-pressed={c.category === key}
                      onClick={() =>
                        change({
                          category: key as NewsContent["category"],
                          questionState: key === "question" ? "pending" : null,
                        })
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label>
                  Relato o pregunta
                  <textarea
                    aria-label="Relato o pregunta"
                    ref={field}
                    value={c.text}
                    onChange={(e) => change({ text: e.target.value })}
                    required
                    maxLength={4000}
                    rows={4}
                  />
                </label>
                {c.category === "question" && (
                  <label>
                    Estado declarado
                    <select
                      aria-label="Estado declarado"
                      value={c.questionState || "pending"}
                      onChange={(e) =>
                        change({
                          questionState: e.target.value as
                            | "pending"
                            | "resolved",
                        })
                      }
                    >
                      <option value="pending">Pendiente</option>
                      <option value="resolved">
                        Resuelta según declaración
                      </option>
                    </select>
                    <span className="care-note">
                      Una resolución familiar no es una respuesta médica
                      verificada.
                    </span>
                  </label>
                )}
                <label>
                  Cuándo ocurrió
                  <select
                    aria-label="Cuándo ocurrió"
                    value={c.precision}
                    onChange={(e) =>
                      change({
                        precision: e.target.value as NewsContent["precision"],
                        date: null,
                        at: null,
                        zone: null,
                      })
                    }
                  >
                    <option value="unknown">No conozco la fecha</option>
                    <option value="day">Conozco solo el día</option>
                    <option value="instant">
                      Conozco fecha y hora con zona
                    </option>
                  </select>
                </label>
                {c.precision !== "unknown" && (
                  <div className="care-form-grid">
                    <label>
                      Día del hecho
                      <input
                        aria-label="Día del hecho"
                        type="date"
                        required
                        value={c.date || ""}
                        onChange={(e) =>
                          change({ date: e.target.value || null })
                        }
                      />
                    </label>
                    <label>
                      Zona horaria{c.precision === "day" ? " (opcional)" : ""}
                      <input
                        aria-label="Zona horaria del hecho"
                        required={c.precision === "instant"}
                        placeholder="America/Argentina/Tucuman"
                        value={c.zone || ""}
                        onChange={(e) =>
                          change({ zone: e.target.value || null })
                        }
                        maxLength={100}
                      />
                    </label>
                  </div>
                )}
                {c.precision === "instant" && (
                  <label>
                    Fecha y hora con offset
                    <input
                      aria-label="Fecha y hora con offset"
                      required
                      placeholder="2026-10-14T08:30:00-03:00"
                      value={c.at || ""}
                      onChange={(e) => change({ at: e.target.value || null })}
                    />
                    <span className="care-note">
                      Incluí el offset. No se elige automáticamente una hora
                      ante cambios de horario.
                    </span>
                  </label>
                )}
                <details>
                  <summary>
                    Vincular a una indicación u ocasión (opcional)
                  </summary>
                  <label>
                    Indicación
                    <select
                      aria-label="Indicación vinculada"
                      value={c.instructionId || ""}
                      onChange={(e) => {
                        const i = instructions.find(
                          (i) => i.id === e.target.value,
                        )
                        linkEpoch.current++
                        change({
                          instructionId: i?.id || null,
                          sourceVersion: i?.current.version || null,
                          scheduleId: null,
                          key: null,
                          occasionDate: null,
                        })
                        setOccasions([])
                      }}
                    >
                      <option value="">Sin vínculo</option>
                      {instructions.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.current.content.medication?.name ||
                            i.current.content.receivedText?.slice(0, 90)}{" "}
                          · v{i.current.version}
                        </option>
                      ))}
                    </select>
                  </label>
                  {c.instructionId && (
                    <label>
                      Programación
                      <select
                        aria-label="Programación vinculada"
                        value={c.scheduleId || ""}
                        onChange={(e) => {
                          const s = schedules.find(
                            (s) => s.id === e.target.value,
                          )
                          linkEpoch.current++
                          change({
                            scheduleId: s?.id || null,
                            sourceVersion:
                              s?.sourceVersion ||
                              instructions.find((i) => i.id === c.instructionId)
                                ?.current.version ||
                              c.sourceVersion,
                            key: null,
                            occasionDate: null,
                          })
                          setOccasions([])
                        }}
                      >
                        <option value="">Solo indicación</option>
                        {schedules
                          .filter((s) => s.instructionId === c.instructionId)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              Desde {s.config.start} · v{s.sourceVersion} ·{" "}
                              {s.config.zone}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {c.scheduleId && (
                    <>
                      <label>
                        Fecha prevista de la ocasión
                        <input
                          aria-label="Fecha prevista de la ocasión"
                          type="date"
                          required
                          value={c.occasionDate || ""}
                          onChange={async (e) => {
                            const day = e.target.value,
                              token = ++linkEpoch.current
                            change({ occasionDate: day || null, key: null })
                            setOccasions([])
                            if (day)
                              try {
                                const result = followReadSchema.parse(
                                  await io(
                                    `/follow-up?schedule=${c.scheduleId}&from=${day}&to=${day}`,
                                  ),
                                )
                                if (token === linkEpoch.current)
                                  setOccasions(result.occasions)
                              } catch {
                                setMessage(
                                  "No pudimos consultar las ocasiones.",
                                )
                              }
                          }}
                        />
                      </label>
                      <label>
                        Ocasión
                        <select
                          aria-label="Ocasión vinculada"
                          required
                          value={c.key || ""}
                          onChange={(e) =>
                            change({ key: e.target.value || null })
                          }
                        >
                          <option value="">Elegí la ocasión</option>
                          {occasions.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.label} · {o.date}
                            </option>
                          ))}
                          {c.key && !occasions.some((o) => o.key === c.key) && (
                            <option value={c.key}>{c.key}</option>
                          )}
                        </select>
                      </label>
                    </>
                  )}
                  <p className="care-note">
                    Este vínculo no cambia ninguna marca de seguimiento.
                  </p>
                </details>
              </>
            )}
            {editor.version > 0 && (
              <label>
                Motivo de {withdraw ? "retiro" : "corrección"}
                <textarea
                  aria-label="Motivo del cambio"
                  ref={reasonField}
                  required
                  value={reason}
                  onChange={(e) => { setReason(e.target.value); setReviewed(false) }}
                  maxLength={1000}
                  rows={2}
                />
              </label>
            )}
            {withdraw && (
              <p>
                Se conserva la historia. Esto no retira las versiones ya
                compartidas; podés gestionarlas en Preparar consulta.
              </p>
            )}
            <div className="care-actions">
              {evidence.length>0 && <label className="care-review-check"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>Revisé el paciente, el relato, la categoría y la fecha antes de guardar.</label>}
              <button className="care-btn" disabled={evidence.length>0 && !reviewed}>
                {withdraw ? "Confirmar retiro" : "Guardar novedad"}
              </button>
              <button
                type="button"
                className="care-btn care-btn-outline"
                onClick={() => setEditor(null)}
              >
                Cancelar
              </button>
            </div>
          </fieldset>
          {message.includes("Otra persona") && (
            <button
              type="button"
              className="care-btn care-btn-outline"
              onClick={async () => {
                const saved = newsDetailSchema.parse(
                  await io(`/news?id=${editor.id}`),
                )
                setDetail(saved)
                setEditor((e) =>
                  e ? { ...e, version: saved.current.version } : null,
                )
                setMessage(
                  "Versión guardada disponible abajo. Tu texto sigue en el formulario: comparalo antes de confirmar otra corrección.",
                )
              }}
            >
              Consultar versión guardada para comparar
            </button>
          )}
        </form>
      )}
      <form
        className="care-news-filters"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget),
            q = new URLSearchParams()
          for (const k of ["category", "from", "to"])
            if (f.get(k)) q.set(k, String(f.get(k)))
          if (f.get("withdrawn")) q.set("withdrawn", "true")
          q.set("zone", Intl.DateTimeFormat().resolvedOptions().timeZone)
          setFilter(q.toString())
        }}
      >
        <label>
          Categoría
          <select aria-label="Categoría de filtro" name="category">
            <option value="">Todas</option>
            {Object.entries(newsCategories).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="care-form-grid">
          <label>
            Desde
            <input aria-label="Filtrar desde" name="from" type="date" />
          </label>
          <label>
            Hasta, inclusive
            <input
              aria-label="Filtrar hasta, inclusive"
              name="to"
              type="date"
            />
          </label>
        </div>
        <label className="care-check">
          <input name="withdrawn" type="checkbox" />
          Incluir retiradas
        </label>
        <button className="care-btn care-btn-outline" disabled={!enabled}>
          Filtrar novedades
        </button>
        <p className="care-note">
          Sin fecha del hecho, se filtra por el día en que se escribió, en la
          zona de este dispositivo.
        </p>
      </form>
      {loaded && !items.length && (
        <p className="care-card">
          Sin novedades registradas con estos filtros. No significa que no haya
          habido síntomas.
        </p>
      )}
      {loaded &&
        items.map((n) => (
          <article className="care-card care-news-item" key={n.id}>
            <span className={`care-news-tag tag-${n.current.content.category}`}>
              {newsCategories[n.current.content.category]}
            </span>
            <p className="care-literal">{n.current.content.text}</p>
            <CareReader label="Escuchar novedad" sections={newsSpeech(n.current.content)} enabled={enabled}/>
            <p className="care-note">{newsWhen(n.current.content)}</p>
            <p className="care-note">
              Escribió {n.creator.name} · {n.creator.at}. Versión{" "}
              {n.current.version} por {n.current.author.name} ·{" "}
              {n.current.author.at}
            </p>
            {n.current.content.questionState && (
              <p>
                {n.current.content.questionState === "pending"
                  ? "Pregunta pendiente"
                  : "Resuelta según declaración familiar"}
              </p>
            )}
            {n.current.withdrawn && <p>Retirada · {n.current.reason}</p>}
            <div className="care-actions">
              <button
                className="care-btn care-btn-outline"
                disabled={disabled}
                onClick={() => void history(n)}
              >
                Historia
              </button>
              {!n.current.withdrawn && (
                <>
                  <button
                    className="care-btn care-btn-outline"
                    disabled={disabled}
                    onClick={() => void open(n)}
                  >
                    Corregir
                  </button>
                  <button
                    className="care-btn care-btn-outline"
                    disabled={disabled}
                    onClick={() => {
                      void open(n)
                      setWithdraw(true)
                    }}
                  >
                    Retirar
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      {next && (
        <button
          className="care-btn care-btn-outline"
          onClick={() => void reload(next)}
        >
          Mostrar más novedades
        </button>
      )}
      {detail && (
        <section className="care-card" aria-label="Historia de la novedad">
          <h3>Historia de la novedad</h3>
          <CareProvenance target="news" id={detail.id}/>
          {detail.history.map((r) => (
            <div key={r.version}>
              <h4>
                Versión {r.version} · {r.withdrawn ? "Retirada" : "Registrada"}
              </h4>
              <p>
                {newsCategories[r.content.category]}
                {r.content.questionState &&
                  ` · ${r.content.questionState === "pending" ? "Pregunta pendiente" : "Resuelta según declaración familiar"}`}
              </p>
              <p className="care-literal">{r.content.text}</p>
              <p>{newsWhen(r.content)}</p>
              <p className="care-note">
                {r.author.name} · {r.author.at}
                {r.reason ? ` · ${r.reason}` : ""}
              </p>
            </div>
          ))}
          <button
            className="care-btn care-btn-outline"
            onClick={() => setDetail(null)}
          >
            Cerrar historia
          </button>
        </section>
      )}
    </section>
  )
}
