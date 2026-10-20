"use client"
import { careDate, careDateTime, sentence } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { newsCategories, newsWhen } from "@/lib/care/news"
import {
  summaryListSchema,
  summaryRecordSchema,
  type SummaryList,
  type SummaryRecord,
  type SummaryCommand,
  type SummaryPeriod,
} from "@/lib/care/summaries"
import { CareSummaryViewer } from "./summary-viewer"
import { CareRequestError, useCareIO } from "./use-care-io"
import { CareReader, CareMessageAudio } from "./care-reader"
import { CareFieldGuide, type GuidedField } from "./field-guide"
import { newsSpeech } from "@/lib/care/assistance-presentation"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
export function CareSummariesPanel({
  patient,
  enabled,
  onDenied,
}: {
  patient: CarePatientSummary
  enabled: boolean
  onDenied: () => void
}) {
  const base = `/api/care/circles/${patient.circleId}/summaries`,
    io = useCareIO(base, enabled, onDenied)
  const [list, setList] = useState<SummaryList | null>(null),
    [record, setRecord] = useState<SummaryRecord | null>(null)
  const [period, setPeriod] = useState<SummaryPeriod>({
    preset: "seven",
    from: null,
    to: null,
    zone: "America/Argentina/Tucuman",
    olderQuestions: true,
  })
  const [periodDraft] = useState(()=>crypto.randomUUID())
  const [selected, setSelected] = useState<string[]>([]),
    [previous, setPrevious] = useState<string | null>(null),
    [recipient, setRecipient] = useState("")
  const [replaces, setReplaces] = useState<string | null>(null),
    [modal, setModal] = useState(false),
    [reviewed, setReviewed] = useState(false)
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState<SummaryCommand | null>(null)
  const [withdraw, setWithdraw] = useState<string | null>(null),
    [reason, setReason] = useState("")
  const lock = useRef(false),
    readEpoch = useRef(0),
    shareButton = useRef<HTMLButtonElement>(null)
  const reload = useCallback(async () => {
    let cursor: string | null = null
    const all: SummaryList["summaries"] = []
    let result: SummaryList
    do {
      result = summaryListSchema.parse(
        await io(cursor ? `?cursor=${cursor}` : ""),
      )
      all.push(...result.summaries)
      cursor = result.next
    } while (cursor)
    setList({ ...result, summaries: all.sort((a, b) => b.version - a.version) })
  }, [io])
  useEffect(() => {
    if (!enabled) return
    const refresh = () =>
      void reload().catch(() =>
        setMessage("No pudimos comprobar las versiones y destinatarios."),
      )
    void Promise.resolve().then(refresh)
    const timer = setInterval(refresh, 15000)
    return () => clearInterval(timer)
  }, [enabled, reload])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- An uncertain permission closes the publication confirmation.
    if (!enabled) setModal(false)
  }, [enabled])
  async function load(id: string, preview = false) {
    const token = ++readEpoch.current
    const next = summaryRecordSchema.parse(
      await io(`?id=${id}${preview ? "&preview=true" : ""}`),
    )
    if (token !== readEpoch.current) return
    setRecord(next)
    setSelected(next.document.news.map((n) => n.id))
    setReviewed(false)
  }
  async function send(command: SummaryCommand) {
    if (lock.current || !enabled) return
    lock.current = true
    setBusy(true)
    setUncertain(command)
    setMessage("")
    try {
      const result = await io("", command)
      if (command.action === "preview" || command.action === "save")
        await load(result.id, command.action === "preview")
      setModal(false)
      setWithdraw(null)
      setMessage(
        command.action === "publish"
          ? "Versión compartida en BataGris con el médico elegido. No se enviaron mensajes ni se acredita lectura."
          : command.action === "save"
            ? "Versión guardada para preparar la consulta. Todavía no está compartida con un médico."
            : command.action === "withdraw"
              ? "Publicación retirada. No se pueden retirar copias ya descargadas."
              : "Vista previa preparada. Revisá las fechas y el contenido.",
      )
      await reload()
      setUncertain(null)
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
  const disabled = !enabled || busy || Boolean(uncertain)
  const displayed =
    record && record.version === 0
      ? {
          ...record,
          document: {
            ...record.document,
            news: record.document.news.filter((n) => selected.includes(n.id)),
            selection: {
              eligible: record.document.news.length,
              included: selected.length,
              excluded: record.document.news.length - selected.length,
            },
          },
        }
      : record
  const chosen = list?.recipients.find((r) => r.id === recipient)
  const periodFields:GuidedField[]=[
    {id:"preset",label:"Período del resumen",value:period.preset,required:true,set:v=>{setPeriod(p=>({...p,preset:v as SummaryPeriod["preset"],from:null,to:null}));setPrevious(null)},options:[{value:"seven",label:"Últimos siete días"},{value:"thirty",label:"Últimos treinta días"},{value:"previous_month",label:"Mes anterior completo"},{value:"custom",label:"Período personalizado"}]},
    ...(period.preset==="custom"?[
      {id:"from",label:"Desde, inclusive",value:period.from || "",set:(v:string)=>setPeriod(p=>({...p,from:v || null})),type:"date" as const,required:true},
      {id:"to",label:"Hasta, inclusive",value:period.to || "",set:(v:string)=>setPeriod(p=>({...p,to:v || null})),type:"date" as const,required:true},
    ]:[]),
    {id:"zone",label:"Zona de referencia del período",value:period.zone,set:v=>setPeriod(p=>({...p,zone:v})),required:true,options:[{value:"America/Argentina/Tucuman",label:"Argentina · Tucumán"},{value:"America/Mexico_City",label:"México · Ciudad de México"},{value:"Europe/Madrid",label:"España · Madrid"},{value:"UTC",label:"UTC"}]},
    {id:"olderQuestions",label:"Preguntas pendientes anteriores",value:period.olderQuestions?"yes":"no",set:v=>setPeriod(p=>({...p,olderQuestions:v==="yes"})),required:true,options:[{value:"yes",label:"Incluir pendientes anteriores"},{value:"no",label:"Solo el período elegido"}]},
  ]
  return (
    <section
      className="care-summaries"
      id="resumen"
      aria-label="Preparar consulta"
    >
      <h2 className="care-section-heading">Mi resumen para la consulta</h2>
      <p className="care-note">
        Reuní lo registrado sobre {patient.name} · {patient.hospitalName}.
        Prepararlo no comparte nada con el médico. Los integrantes autorizados
        del círculo pueden consultar las versiones guardadas.
      </p>
      <form
        className="care-card care-summary-form"
        onSubmit={(e) => {
          e.preventDefault()
          void send({
            action: "preview",
            operationId: crypto.randomUUID(),
            id: crypto.randomUUID(),
            period,
          })
        }}
      >
        <fieldset disabled={disabled}>
          <CareFieldGuide form="summary" draftId={periodDraft} fields={periodFields} revisionKey={JSON.stringify(period)} zone={period.zone} disabled={disabled}/>
          <CareReader label="Escuchar período y pasos" enabled={!disabled} sections={[{title:"Preparar consulta",lines:[`${patient.name}. ${patient.hospitalName}.`,`Período elegido: ${periodFields[0].options?.find(o=>o.value===period.preset)?.label}. ${period.preset==="custom"?`Desde ${period.from || "Sin elegir"} hasta ${period.to || "Sin elegir"}, inclusive.`:"El servidor mostrará las fechas inclusivas concretas al preparar la vista previa."}`,`Zona: ${period.zone}.`,"Preparar no guarda una versión ni comparte. Después revisás la selección, guardás una versión y confirmás por separado Compartir en BataGris."]}]}/>
          <label>
            Período
            <select
              aria-label="Período"
              value={period.preset}
              onChange={(e) => {
                setPeriod((p) => ({
                  ...p,
                  preset: e.target.value as SummaryPeriod["preset"],
                  from: null,
                  to: null,
                }))
                setPrevious(null)
              }}
            >
              <option value="seven">Últimos siete días</option>
              <option value="thirty">Últimos treinta días</option>
              <option value="previous_month">Mes anterior completo</option>
              <option value="custom">Período personalizado</option>
            </select>
          </label>
          {period.preset === "custom" && (
            <div className="care-form-grid">
              <label>
                Desde
                <input
                  aria-label="Período desde"
                  type="date"
                  value={period.from || ""}
                  required
                  onChange={(e) =>
                    setPeriod((p) => ({ ...p, from: e.target.value }))
                  }
                />
              </label>
              <label>
                Hasta, inclusive
                <input
                  aria-label="Período hasta, inclusive"
                  type="date"
                  value={period.to || ""}
                  required
                  onChange={(e) =>
                    setPeriod((p) => ({ ...p, to: e.target.value }))
                  }
                />
              </label>
            </div>
          )}
          <label>
            Zona de referencia
            <input
              aria-label="Zona de referencia"
              required
              value={period.zone}
              onChange={(e) =>
                setPeriod((p) => ({ ...p, zone: e.target.value }))
              }
              maxLength={100}
            />
          </label>
          <p className="care-note">
            Máximo 93 días inclusivos. Cada programación conserva su fecha local
            y zona de origen. El servidor confirma las fechas de los períodos
            rápidos.
          </p>
          <label className="care-check">
            <input
              type="checkbox"
              checked={period.olderQuestions}
              onChange={(e) =>
                setPeriod((p) => ({ ...p, olderQuestions: e.target.checked }))
              }
            />
            Reunir también preguntas pendientes anteriores, en una sección
            separada
          </label>
          <button className="care-btn">Preparar vista previa</button>
        </fieldset>
      </form>
      {message && (
        <p className="care-alert" role="status">
          {message}
        </p>
      )}
      <CareMessageAudio text={message}/>
      {uncertain && (
        <button
          className="care-btn care-btn-outline"
          disabled={!enabled || busy}
          onClick={() => void send(uncertain)}
        >
          Comprobar el mismo pedido
        </button>
      )}
      {record?.version === 0 && (
        <section className="care-card">
          <h3>Elegí novedades y preguntas</h3>
          <p>
            Las indicaciones, ocasiones e indicadores se incluyen completos.
            Excluir una nota no cambia esas cifras.
          </p>
          <CareReader label="Escuchar novedades y selección" enabled={!disabled} sections={record.document.news.map(n=>({title:`${selected.includes(n.id)?"Incluida":"Excluida"}: ${newsCategories[n.current.content.category]}`,lines:newsSpeech(n.current.content).flatMap(s=>s.lines)}))}/>
          {record.document.news.map((n) => (
            <label className="care-check care-news-choice" key={n.id}>
              <input
                type="checkbox"
                disabled={disabled}
                checked={selected.includes(n.id)}
                onChange={(e) => {
                  setSelected((ids) =>
                    e.target.checked
                      ? [...ids, n.id]
                      : ids.filter((id) => id !== n.id),
                  )
                  setReviewed(false)
                }}
              />
              <span>
                <strong>{newsCategories[n.current.content.category]}</strong> ·{" "}
                {newsWhen(n.current.content)}
                <span className="care-literal">{n.current.content.text}</span>
                {n.section === "older_question" && (
                  <small>Pregunta pendiente anterior</small>
                )}
              </span>
            </label>
          ))}
          {!record.document.news.length && (
            <p>Sin novedades registradas para este alcance.</p>
          )}
        </section>
      )}
      {displayed && (
        <CareSummaryViewer
          key={displayed.id}
          record={displayed}
          enabled={enabled}
          onDenied={onDenied}
          exportUrl={
            displayed.version ? `${base}?id=${displayed.id}` : undefined
          }
        />
      )}
      {record?.version === 0 && (
        <div className="care-card">
          <label className="care-check">
            <input
              type="checkbox"
              disabled={disabled}
              checked={reviewed}
              onChange={(e) => setReviewed(e.target.checked)}
            />
            Revisé este paciente, las fechas, el corte y el contenido
            seleccionado.
          </label>
          <button
            className="care-btn"
            disabled={disabled || !reviewed}
            onClick={() =>
              void send({
                action: "save",
                operationId: crypto.randomUUID(),
                id: crypto.randomUUID(),
                previewId: record.id,
                selected,
                previousId: previous,
                reviewed: true,
              })
            }
          >
            Guardar versión revisada
          </button>
        </div>
      )}
      {record && record.version > 0 && (
        <div className="care-card">
          <h3>Versión {record.version} guardada</h3>
          <CareReader label="Escuchar versión y destinatario" enabled={!disabled} sections={[{title:"Compartir una versión concreta",lines:[`Versión ${record.version}. Del ${record.document.period.from} al ${record.document.period.to}, inclusive.`,`Destinatario: ${chosen?.name || "Todavía no elegido"}.`,"Compartir requiere otra confirmación. No envía mensajes ni acredita lectura médica.",...(list?.recipients.map(r=>`Destinatario habilitado: ${r.name}`) || [])]}]}/>
          <label>
            Destinatario habilitado por administración
            <select
              aria-label="Destinatario habilitado por administración"
              value={recipient}
              disabled={disabled}
              onChange={(e) => {
                setRecipient(e.target.value)
                setReplaces(null)
              }}
            >
              <option value="">Elegí un médico</option>
              {list?.recipients.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          {!list?.recipients.length && (
            <p>
              Administración debe habilitar un médico destinatario de esta ficha
              antes de compartir.
            </p>
          )}
          {recipient && (
            <label>
              Publicación anterior que sustituye (opcional)
              <select
                aria-label="Publicación anterior que sustituye"
                value={replaces || ""}
                onChange={(e) => setReplaces(e.target.value || null)}
              >
                <option value="">Conservar publicaciones anteriores</option>
                {list?.publications
                  .filter(
                    (p) =>
                      p.authorizationId === recipient &&
                      p.state === "active" &&
                      p.summaryId !== record.id,
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      Versión {p.version} · {careDateTime(p.at)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <div className="care-actions">
            <button
              className="care-btn"
              ref={shareButton}
              disabled={disabled || !chosen}
              onClick={() => setModal(true)}
            >
              Compartir en BataGris
            </button>
            <button
              className="care-btn care-btn-outline"
              disabled={disabled}
              onClick={() => {
                setPrevious(record.id)
                setPeriod({ ...record.document.period, preset: "custom" })
                setRecord(null)
                setMessage(
                  "Prepará otra vista previa del mismo período. Se conservará la relación con la versión anterior.",
                )
              }}
            >
              Preparar nueva versión
            </button>
          </div>
        </div>
      )}
      <section className="care-card">
        <h3>Versiones guardadas</h3>
        {list?.summaries.map((s) => (
          <button
            key={s.id}
            className="care-summary-list-item"
            disabled={disabled}
            onClick={() => {
              setMessage("")
              void load(s.id).catch(() =>
                setMessage("No pudimos consultar la versión."),
              )
            }}
          >
            Versión {s.version} · {careDate(s.from)} a {careDate(s.to)}
            <span>
              {s.name} · {careDateTime(s.at)}
            </span>
          </button>
        ))}
        {list && !list.summaries.length && (
          <p>Todavía no hay versiones guardadas.</p>
        )}
      </section>
      <section className="care-card">
        <h3>Publicaciones en BataGris</h3>
        <p className="care-note">
          Retirar una publicación conserva la autorización administrativa y la
          historia. No recupera copias descargadas.
        </p>
        {list?.publications.map((p) => (
          <article key={p.id} className="care-summary-publication">
            <p>
              Versión {p.version} · {p.recipient} ·{" "}
              {p.state === "active"
                ? "Disponible"
                : p.state === "replaced"
                  ? "Sustituida"
                  : "Retirada"}
            </p>
            <p className="care-note">
              Del {careDate(p.from)} al {careDate(p.to)}, inclusive · Compartió {p.name} · {careDateTime(p.at)}
            </p>
            {p.affected && (
              <p className="care-alert">
                Hay fuentes corregidas o retiradas después de esta publicación.
                Su contenido original se conserva.
              </p>
            )}
            {p.state !== "withdrawn" && (
              <button
                className="care-btn care-btn-outline"
                disabled={disabled}
                onClick={() => {
                  setWithdraw(p.id)
                  setReason("")
                }}
              >
                Retirar publicación
              </button>
            )}
          </article>
        ))}
        {list && !list.publications.length && <p>Sin publicaciones.</p>}
        {withdraw && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void send({
                action: "withdraw",
                operationId: crypto.randomUUID(),
                id: withdraw,
                expectedVersion: 1,
                reason,
              })
            }}
          >
            <label>
              Motivo del retiro
              <textarea
                aria-label="Motivo del retiro de publicación"
                required
                value={reason}
                maxLength={1000}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <div className="care-actions">
              <button className="care-btn" disabled={disabled}>
                Confirmar retiro de publicación
              </button>
              <button
                type="button"
                className="care-btn care-btn-outline"
                onClick={() => setWithdraw(null)}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
        <button
          className="care-btn care-btn-outline"
          disabled={disabled}
          onClick={() =>
            void reload().catch(() => setMessage("No pudimos actualizar."))
          }
        >
          Actualizar versiones y publicaciones
        </button>
      </section>
      <Dialog open={modal && enabled} onOpenChange={setModal}>
        <DialogContent
          className="care-dialog care-share-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (enabled) shareButton.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>Compartir esta versión en BataGris</DialogTitle>
            <DialogDescription>
              {patient.name} · {patient.hospitalName}. Del{" "}
              {careDate(record?.document.period.from)} al {careDate(record?.document.period.to)},
              inclusive. Destinatario: {chosen?.name}. Versión {record?.version}
              .
            </DialogDescription>
          </DialogHeader>
          <CareReader label="Escuchar confirmación de publicación" enabled={enabled && modal} sections={[{title:"Confirmación de publicación",lines:[`${patient.name}. ${patient.hospitalName}. Versión ${record?.version}.`,`Del ${record?.document.period.from} al ${record?.document.period.to}, inclusive. Destinatario: ${chosen?.name}.`,"Confirmar publicación comparte esta versión revisada en BataGris. No significa que el médico la haya leído."]}]}/>
          <p>
            Se comparte exactamente la versión revisada, con su corte{" "}
            {sentence(careDateTime(record?.document.cutoff, record?.document.period.zone))} No se envían mensajes ni se acredita
            lectura. El acceso continúa si cambia la membresía de quien publica,
            hasta retirar la publicación o revocar la autorización.
          </p>
          {record && (
            <CareSummaryViewer
              record={record}
              enabled={enabled}
              onDenied={onDenied}
            />
          )}
          <div className="care-actions">
            <button
              className="care-btn care-btn-outline"
              disabled={busy}
              onClick={() => setModal(false)}
            >
              Cancelar
            </button>
            <button
              className="care-btn"
              disabled={disabled || !chosen}
              onClick={() =>
                record &&
                void send({
                  action: "publish",
                  operationId: crypto.randomUUID(),
                  id: crypto.randomUUID(),
                  summaryId: record.id,
                  authorizationId: recipient,
                  replacesId: replaces,
                  reviewed: true,
                })
              }
            >
              Confirmar publicación
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
