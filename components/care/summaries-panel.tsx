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
import { Check, Info, Send } from "lucide-react"
import { DateParts } from "./sections/ui"
import { newsSpeech } from "@/lib/care/assistance-presentation"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { lugarDe } from "@/lib/care/personal"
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
  // Tres pasos (mockup 19): período → qué incluir (vista previa, versión 0) → compartir (versión guardada).
  const step = !record ? 1 : record.version === 0 ? 2 : 3
  const STEPS = ["Período", "Qué incluir", "Compartir"]
  const sm = "min-h-11 px-4 text-[0.9375rem]"
  const presets = [["seven", "Últimos siete días"], ["thirty", "Últimos treinta días"], ["previous_month", "Mes anterior completo"], ["custom", "Período personalizado"]] as const
  const zones = [["America/Argentina/Tucuman", "Argentina · Tucumán"], ["America/Mexico_City", "México · Ciudad de México"], ["Europe/Madrid", "España · Madrid"], ["UTC", "UTC"]] as const
  const zoneOptions = zones.some(([z]) => z === period.zone) ? zones : ([...zones, [period.zone, period.zone]] as const)
  const chip = (on: boolean) => `cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`
  const pick = (legend: string, options: readonly (readonly [string, string])[], value: string, set: (v: string) => void) => (
    <fieldset>
      <legend className="cuidado-label">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={value === v} className={chip(value === v)} onClick={() => set(v)}>
            {value === v && <Check className="h-4 w-4" aria-hidden="true" />}
            {l}
          </button>
        ))}
      </div>
    </fieldset>
  )
  return (
    <div className="space-y-5" id="resumen">
      <section className="cuidado-card space-y-5 p-5" aria-label="Preparar consulta">
        <ol className="flex flex-wrap gap-x-5 gap-y-2" aria-label={`Paso ${step} de 3`}>
          {STEPS.map((s, i) => {
            const n = i + 1, done = n < step, on = n === step
            return (
              <li key={s} className={`flex items-center gap-2 ${on ? "font-medium text-care-ink" : "text-care-muted"}`}>
                <span aria-hidden="true" className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[0.8125rem] ${on ? "bg-care-purple text-white" : done ? "bg-care-green-soft text-care-green-ink" : "bg-care-bg2"}`}>
                  {done ? <Check className="h-4 w-4" /> : n}
                </span>
                {s}
                <span className="sr-only">{done ? " (hecho)" : on ? " (paso actual)" : ""}</span>
              </li>
            )
          })}
        </ol>
        {step === 1 && (
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault()
              void send({ action: "preview", operationId: crypto.randomUUID(), id: crypto.randomUUID(), period })
            }}
          >
            <p className="text-care-muted">
              Reuní lo registrado sobre {patient.name} · {lugarDe(patient)}. Prepararlo no comparte nada con el médico. Los integrantes autorizados del círculo pueden consultar las versiones guardadas.
            </p>
            <fieldset disabled={disabled} className="space-y-5">
              <CareFieldGuide form="summary" draftId={periodDraft} fields={periodFields} revisionKey={JSON.stringify(period)} zone={period.zone} disabled={disabled} />
              {pick("Período del resumen", presets, period.preset, (v) => {
                setPeriod((p) => ({ ...p, preset: v as SummaryPeriod["preset"], from: null, to: null }))
                setPrevious(null)
              })}
              {period.preset === "custom" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <DateParts id="res-desde" legend="Desde, inclusive" value={period.from ?? ""} onChange={(v) => setPeriod((p) => ({ ...p, from: v || null }))} />
                  <DateParts id="res-hasta" legend="Hasta, inclusive" value={period.to ?? ""} onChange={(v) => setPeriod((p) => ({ ...p, to: v || null }))} />
                </div>
              )}
              {pick("Zona de referencia del período", zoneOptions, period.zone, (v) => setPeriod((p) => ({ ...p, zone: v })))}
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={period.olderQuestions} onChange={(e) => setPeriod((p) => ({ ...p, olderQuestions: e.target.checked }))} />
                <span>Reunir también preguntas pendientes anteriores, en una sección separada</span>
              </label>
              <p className="text-[0.9375rem] text-care-muted">Máximo 93 días inclusivos. Cada programación conserva su fecha local y zona de origen. El servidor confirma las fechas de los períodos rápidos.</p>
              <CareReader label="Escuchar período y pasos" enabled={!disabled} sections={[{title:"Preparar consulta",lines:[`${patient.name}. ${lugarDe(patient)}.`,`Período elegido: ${periodFields[0].options?.find(o=>o.value===period.preset)?.label}. ${period.preset==="custom"?`Desde ${period.from || "Sin elegir"} hasta ${period.to || "Sin elegir"}, inclusive.`:"El servidor mostrará las fechas inclusivas concretas al preparar la vista previa."}`,`Zona: ${period.zone}.`,"Preparar no guarda una versión ni comparte. Después revisás la selección, guardás una versión y confirmás por separado Compartir en BataGris."]}]}/>
              <button className="cuidado-btn w-full sm:w-auto">Preparar vista previa</button>
            </fieldset>
          </form>
        )}
        {step === 2 && record && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-care-bg2 p-4">
              <p className="text-[0.9375rem] text-care-muted">Período</p>
              <p className="font-medium">Del {careDate(record.document.period.from)} al {careDate(record.document.period.to)}, inclusive</p>
              <button type="button" className="cuidado-btn-ghost -ml-3 mt-1 text-[0.9375rem]" disabled={disabled} onClick={() => setRecord(null)}>
                Cambiar período
              </button>
            </div>
            <h2 className="text-[1.0625rem] font-medium">Qué incluir</h2>
            <p className="text-[0.9375rem] text-care-muted">
              {selected.length} de {record.document.news.length} elegidas. Las indicaciones, ocasiones e indicadores se incluyen completos; excluir una nota no cambia esas cifras.
            </p>
            <CareReader label="Escuchar novedades y selección" enabled={!disabled} sections={record.document.news.map(n=>({title:`${selected.includes(n.id)?"Incluida":"Excluida"}: ${newsCategories[n.current.content.category]}`,lines:newsSpeech(n.current.content).flatMap(s=>s.lines)}))}/>
            <div className="space-y-2">
              {record.document.news.map((n) => {
                const on = selected.includes(n.id)
                return (
                  <label key={n.id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 ${on ? "border-care-purple bg-care-purple-soft" : "border-care-line-strong bg-care-surface"}`}>
                    <input
                      type="checkbox"
                      className="mt-1 h-5 w-5 accent-[#5446B5]"
                      disabled={disabled}
                      checked={on}
                      onChange={(e) => {
                        setSelected((ids) => (e.target.checked ? [...ids, n.id] : ids.filter((id) => id !== n.id)))
                        setReviewed(false)
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.9375rem] font-medium">{newsCategories[n.current.content.category]}{n.section === "older_question" ? " · pregunta pendiente anterior" : ""}</span>
                      <span className="care-literal block">{n.current.content.text}</span>
                      <span className="block text-[0.9375rem] text-care-muted">{newsWhen(n.current.content)}</span>
                    </span>
                  </label>
                )
              })}
              {!record.document.news.length && <p className="text-care-muted">Sin novedades registradas para este alcance.</p>}
            </div>
            {displayed && <details className="rounded-2xl border border-care-line px-4"><summary className="flex min-h-11 cursor-pointer items-center font-medium">Ver cómo queda el resumen</summary><div className="pb-4"><CareSummaryViewer key={displayed.id} record={displayed} enabled={enabled} onDenied={onDenied} look="cuidado" /></div></details>}
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4">
              <input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" disabled={disabled} checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
              <span>Revisé este paciente, las fechas, el corte y el contenido seleccionado.</span>
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" className="cuidado-btn sm:flex-1" disabled={disabled || !reviewed} onClick={() => void send({ action: "save", operationId: crypto.randomUUID(), id: crypto.randomUUID(), previewId: record.id, selected, previousId: previous, reviewed: true })}>
                Guardar esta versión
              </button>
              <button type="button" className="cuidado-btn-outline" disabled={disabled} onClick={() => setRecord(null)}>
                Volver al período
              </button>
            </div>
            <p className="flex items-start gap-2 text-[0.9375rem] text-care-muted"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Guardar no comparte: el paso siguiente pide elegir el médico y confirmar.</p>
          </div>
        )}
        {step === 3 && record && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-care-bg2 p-4">
              <p className="font-medium">Versión {record.version} · del {careDate(record.document.period.from)} al {careDate(record.document.period.to)}</p>
              <p className="text-[0.9375rem] text-care-muted">{record.document.news.length === 1 ? "1 elemento elegido" : `${record.document.news.length} elementos elegidos`}</p>
            </div>
            <details className="rounded-2xl border border-care-line px-4"><summary className="flex min-h-11 cursor-pointer items-center font-medium">Ver la versión</summary><div className="pb-4"><CareSummaryViewer key={record.id} record={record} enabled={enabled} onDenied={onDenied} exportUrl={`${base}?id=${record.id}`} look="cuidado" /></div></details>
            <CareReader label="Escuchar versión y destinatario" enabled={!disabled} sections={[{title:"Compartir una versión concreta",lines:[`Versión ${record.version}. Del ${record.document.period.from} al ${record.document.period.to}, inclusive.`,`Destinatario: ${chosen?.name || "Todavía no elegido"}.`,"Compartir requiere otra confirmación. No envía mensajes ni acredita lectura médica.",...(list?.recipients.map(r=>`Destinatario habilitado: ${r.name}`) || [])]}]}/>
            {list?.recipients.length ? (
              pick("¿Con qué médico la compartís?", list.recipients.map((r) => [r.id, r.name] as const), recipient, (v) => { setRecipient(v); setReplaces(null) })
            ) : (
              <p className="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]">Administración debe habilitar un médico destinatario de esta ficha antes de compartir.</p>
            )}
            {list?.recipients.length ? <p className="cuidado-hint -mt-2">Solo aparecen los médicos que habilitó administración.</p> : null}
            {recipient && (list?.publications.some((p) => p.authorizationId === recipient && p.state === "active" && p.summaryId !== record.id)) && (
              pick("¿Reemplaza una publicación anterior? (opcional)", [["", "Conservar publicaciones anteriores"] as const, ...list!.publications.filter((p) => p.authorizationId === recipient && p.state === "active" && p.summaryId !== record.id).map((p) => [p.id, `Versión ${p.version} · ${careDateTime(p.at)}`] as const)], replaces ?? "", (v) => setReplaces(v || null))
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" className="cuidado-btn sm:flex-1" ref={shareButton} disabled={disabled || !chosen} onClick={() => setModal(true)}>
                <Send className="h-5 w-5" aria-hidden="true" />
                Compartir en Bata Gris
              </button>
              <button
                type="button"
                className="cuidado-btn-outline"
                disabled={disabled}
                onClick={() => {
                  setPrevious(record.id)
                  setPeriod({ ...record.document.period, preset: "custom" })
                  setRecord(null)
                  setMessage("Prepará otra vista previa del mismo período. Se conservará la relación con la versión anterior.")
                }}
              >
                Preparar nueva versión
              </button>
            </div>
            <p className="flex items-start gap-2 text-[0.9375rem] text-care-muted"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />No envía mensajes ni avisa al médico, y no acredita que lo haya leído. Podés retirar la publicación después; las copias ya descargadas no se pueden retirar.</p>
          </div>
        )}
        {message && <p className="rounded-2xl bg-care-bg2 px-4 py-3 text-[0.9375rem]" role="status">{message}</p>}
        <CareMessageAudio text={message}/>
        {uncertain && (
          <button type="button" className={`cuidado-btn-outline ${sm}`} disabled={!enabled || busy} onClick={() => void send(uncertain)}>
            Comprobar el mismo pedido
          </button>
        )}
      </section>
      <section className="cuidado-card p-5" aria-labelledby="res-versiones">
        <details open={Boolean(withdraw)}>
          <summary className="flex min-h-11 cursor-pointer items-center font-medium" id="res-versiones">Versiones guardadas y publicaciones ({(list?.summaries.length ?? 0) + (list?.publications.length ?? 0)})</summary>
          <div className="space-y-4 pt-2">
            <div>
              <h3 className="font-medium">Versiones guardadas</h3>
              {list && !list.summaries.length && <p className="text-care-muted">Todavía no hay versiones guardadas.</p>}
              <ul className="divide-y divide-care-line">
                {list?.summaries.map((s) => (
                  <li key={s.id}>
                    <button type="button" className="flex min-h-12 w-full flex-col items-start justify-center py-2 text-left hover:underline" disabled={disabled} onClick={() => { setMessage(""); void load(s.id).catch(() => setMessage("No pudimos consultar la versión.")) }}>
                      <span>Versión {s.version} · {careDate(s.from)} a {careDate(s.to)}</span>
                      <span className="text-[0.9375rem] text-care-muted">{s.name} · {careDateTime(s.at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-medium">Publicaciones en Bata Gris</h3>
              <p className="text-[0.9375rem] text-care-muted">Retirar una publicación conserva la autorización administrativa y la historia. No recupera copias descargadas.</p>
              {list && !list.publications.length && <p className="text-care-muted">Sin publicaciones.</p>}
              <ul className="divide-y divide-care-line">
                {list?.publications.map((p) => (
                  <li key={p.id} className="space-y-1 py-3">
                    <p>Versión {p.version} · {p.recipient} · {p.state === "active" ? "Disponible" : p.state === "replaced" ? "Sustituida" : "Retirada"}</p>
                    <p className="text-[0.9375rem] text-care-muted">Del {careDate(p.from)} al {careDate(p.to)}, inclusive · Compartió {p.name} · {careDateTime(p.at)}</p>
                    {p.affected && <p className="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]">Hay fuentes corregidas o retiradas después de esta publicación. Su contenido original se conserva.</p>}
                    {p.state !== "withdrawn" && (
                      <button type="button" className={`cuidado-btn-outline ${sm}`} disabled={disabled} onClick={() => { setWithdraw(p.id); setReason("") }}>
                        Retirar publicación
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {withdraw && (
                <form className="mt-3 space-y-3 rounded-2xl bg-care-danger-soft p-4" onSubmit={(e) => { e.preventDefault(); void send({ action: "withdraw", operationId: crypto.randomUUID(), id: withdraw, expectedVersion: 1, reason }) }}>
                  <div>
                    <label className="cuidado-label" htmlFor="res-retiro">Motivo del retiro</label>
                    <textarea id="res-retiro" className="cuidado-field" aria-label="Motivo del retiro de publicación" required value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className={`cuidado-btn ${sm}`} disabled={disabled}>Confirmar retiro de publicación</button>
                    <button type="button" className={`cuidado-btn-outline ${sm}`} onClick={() => setWithdraw(null)}>Cancelar</button>
                  </div>
                </form>
              )}
            </div>
            <button type="button" className={`cuidado-btn-ghost ${sm}`} disabled={disabled} onClick={() => void reload().catch(() => setMessage("No pudimos actualizar."))}>
              Actualizar versiones y publicaciones
            </button>
          </div>
        </details>
      </section>
      <Dialog open={modal && enabled} onOpenChange={setModal}>
        <DialogContent
          className="cuidado-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (enabled) shareButton.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle className="cuidado-title text-[1.375rem]">Compartir esta versión en Bata Gris</DialogTitle>
            <DialogDescription className="text-care-muted">
              {patient.name} · {lugarDe(patient)}. Del {careDate(record?.document.period.from)} al {careDate(record?.document.period.to)}, inclusive. Destinatario: {chosen?.name}. Versión {record?.version}.
            </DialogDescription>
          </DialogHeader>
          <CareReader label="Escuchar confirmación de publicación" enabled={enabled && modal} sections={[{title:"Confirmación de publicación",lines:[`${patient.name}. ${lugarDe(patient)}. Versión ${record?.version}.`,`Del ${record?.document.period.from} al ${record?.document.period.to}, inclusive. Destinatario: ${chosen?.name}.`,"Confirmar publicación comparte esta versión revisada en BataGris. No significa que el médico la haya leído."]}]}/>
          <p className="text-[0.9375rem]">
            Se comparte exactamente la versión revisada, con su corte {sentence(careDateTime(record?.document.cutoff, record?.document.period.zone))} No se envían mensajes ni se acredita lectura. El acceso continúa si cambia la membresía de quien publica, hasta retirar la publicación o revocar la autorización.
          </p>
          {record && (
            <details className="rounded-2xl border border-care-line px-4"><summary className="flex min-h-11 cursor-pointer items-center font-medium">Ver la versión</summary><div className="pb-4"><CareSummaryViewer record={record} enabled={enabled} onDenied={onDenied} look="cuidado" /></div></details>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" className="cuidado-btn-outline" disabled={busy} onClick={() => setModal(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="cuidado-btn sm:flex-1"
              disabled={disabled || !chosen}
              onClick={() =>
                record &&
                void send({ action: "publish", operationId: crypto.randomUUID(), id: crypto.randomUUID(), summaryId: record.id, authorizationId: recipient, replacesId: replaces, reviewed: true })
              }
            >
              Confirmar publicación
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
