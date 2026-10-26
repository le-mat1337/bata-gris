"use client"
import { careDate, sentence } from "@/lib/care/datetime"
import { CareCoordination } from "./coordination-panel"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { regimen, type CareInstruction } from "@/lib/care/instructions"
import {
  configProblem,
  dayInZone,
  shiftDay,
  followListSchema,
  followReadSchema,
  followReceiptSchema,
  closureReason,
  occasionCounts,
  occasionState,
  type FollowCommand,
  type ScheduleConfig,
  type Schedule,
  type Occasion,
} from "@/lib/care/follow-up"
import { InstructionSummary, instructionLabel, instructionTitle } from "./instruction-summary"
import { CareReader, CareMessageAudio } from "./care-reader"
import { CareFieldGuide, type GuidedField } from "./field-guide"
import { useCareAssistance } from "./assistance-provider"
import type { AssistReference } from "@/lib/care/assistance"
import { CareProvenance } from "./provenance"
import { lugarDe } from "@/lib/care/personal"
const followTimestamp = (value: string, zone: string) =>
  new Date(value).toLocaleString("es-AR", {
    timeZone: zone,
    dateStyle: "short",
    timeStyle: "short",
  })
const emptyCommand = (): FollowCommand => ({
  action: "activate",
  operationId: crypto.randomUUID(),
  scheduleId: crypto.randomUUID(),
  instructionId: crypto.randomUUID(),
  sourceVersion: 1,
  expectedVersion: 0,
  reviewed: true,
  config: null,
  key: null,
  outcome: null,
  precision: null,
  date: null,
  at: null,
  note: null,
})
const initialConfig = (): ScheduleConfig => ({
  zone: "America/Argentina/Tucuman",
  start: "",
  end: null,
  mode: "daily",
  slots: [{ label: "Ocasión 1", time: null }],
  weekdays: [],
  hours: null,
  anchor: null,
})
const errors: Record<string, string> = {
  source_frequency:
    "La organización no coincide con la frecuencia estructurada de origen. Revisá la indicación recibida antes de cambiarla.",
  duration_incomplete:
    "La duración está expresada en días pero falta su inicio o fin. Conservá la indicación como referencia hasta conocerlo; no inventes una fecha.",
  restart_tomorrow:
    "Para reemplazar o reanudar, elegí un inicio posterior a hoy y al inicio de las organizaciones anteriores.",
  treatment_end:
    "El seguimiento debe respetar la fecha de fin del tratamiento. Completá ese fin o uno anterior.",
  zone_conflict: "Conservá la zona horaria de la organización anterior de esta indicación.",
  cancelled: "La ocasión fue cancelada. Actualizá el seguimiento para ver el cambio.",
  future_or_invalid: "Revisá cuándo ocurrió: no puede ser una fecha u hora futura.",
}
export function CareFollowUp({
  patient,
  enabled,
  onDenied,
  instructions,
}: {
  patient: CarePatientSummary
  enabled: boolean
  onDenied: () => void
  instructions: CareInstruction[]
}) {
  const assistance=useCareAssistance()
  const [evidence,setEvidence]=useState<AssistReference[]>([]),[organizeId,setOrganizeId]=useState(()=>crypto.randomUUID())
  const [schedules, setSchedules] = useState<Schedule[]>([]),
    [selected, setSelected] = useState("")
  const [loadedRange, setLoadedRange] = useState<{ schedule: string; day: string } | null>(null)
  const [items, setItems] = useState<Occasion[]>([]),
    [date, setDate] = useState(""),
    [todayMode, setTodayMode] = useState(true)
  const [now, setNow] = useState(new Date()),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("")
  const loadFailed = useRef(false)
  const [organize, setOrganize] = useState(false),
    [instruction, setInstruction] = useState("")
  const [modeChosen, setModeChosen] = useState(false)
  const [config, setConfig] = useState<ScheduleConfig>(initialConfig),
    [preview, setPreview] = useState<
      { date: string; label: string; at: string | null; anomaly: boolean }[] | null
    >(null)
  const [draft, setDraft] = useState<FollowCommand | null>(null),
    [pending, setPending] = useState<FollowCommand | null>(null),
    [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false),
    [conflict, setConflict] = useState(false)
  const allowed = useRef(enabled),
    alive = useRef(true),
    sequence = useRef(0),
    listSequence = useRef(0)
  useLayoutEffect(() => {
    allowed.current = enabled
  }, [enabled])
  useLayoutEffect(() => {
    sequence.current++
  }, [selected, date, todayMode, enabled])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const editorHeading = useRef<HTMLHeadingElement>(null)
  const sectionHeading = useRef<HTMLHeadingElement>(null)
  const editorOperation = draft?.operationId
  useEffect(() => {
    if (organize || editorOperation) editorHeading.current?.focus()
  }, [organize, editorOperation, preview])
  const base = `/api/care/circles/${patient.circleId}/follow-up`
  const schedule = schedules.find((s) => s.id === selected)
  const source = instructions.find((i) => i.id === instruction)
  const request = useCallback(
    async (url: string, command?: FollowCommand) => {
      if (!allowed.current) throw Error("Esperá la comprobación de acceso.")
      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
        ...(command
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(command),
            }
          : {}),
      })
      if (!alive.current) throw Error("Contexto anterior")
      if (response.status === 401 || response.status === 404) {
        onDenied()
        throw Error("Acceso no disponible")
      }
      const data = await response.json()
      if (!response.ok)
        throw Object.assign(
          Error(errors[data.code] || data.error || "No pudimos comprobar el resultado."),
          { status: response.status },
        )
      return data
    },
    [onDenied],
  )
  const refresh = useCallback(async () => {
    if (!allowed.current) return
    const seq = ++listSequence.current
    try {
      const all: Schedule[] = []
      let cursor: string | null = null
      do {
        const page = followListSchema.parse(
          await request(base + (cursor ? `?cursor=${cursor}` : "")),
        )
        all.push(...page.schedules)
        cursor = page.next
      } while (cursor)
      if (!alive.current || seq !== listSequence.current) return
      setSchedules(all)
      // Una lectura correcta solo borra un error de lectura: una validación a la vista no se pierde.
      if (loadFailed.current) { loadFailed.current = false; setError("") }
      if (!selected && all.length) {
        const q=new URLSearchParams(window.location.search), target=all.find(s=>s.id===q.get("schedule")), day=q.get("date")
        setSelected(target?.id||all.find((s) => !s.closedAt)?.id || all[0].id)
        if(target&&day&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&!Number.isNaN(Date.parse(day))){setDate(day);setTodayMode(false)}
      }
    } catch (e) {
      if (alive.current && seq === listSequence.current) {
        setItems([])
        setLoadedRange(null)
        loadFailed.current = true
        setError((e as Error).message)
      }
    }
  }, [base, request, selected])
  useEffect(() => {
    const t = setTimeout(() => void refresh(), 0)
    return () => clearTimeout(t)
  }, [refresh, enabled])
  const load = useCallback(async () => {
    if (!schedule || !allowed.current) return
    const day = todayMode ? dayInZone(schedule.config.zone) : date
    if (!day) return
    const seq = ++sequence.current
    try {
      const data = followReadSchema.parse(
        await request(`${base}?schedule=${schedule.id}&from=${shiftDay(day, -6)}&to=${day}`),
      )
      if (!alive.current || seq !== sequence.current) return
      setDate(day)
      setItems(data.occasions)
      setLoadedRange({ schedule: schedule.id, day })
      setNow(new Date(data.now))
      // Una lectura correcta solo borra un error de lectura: una validación a la vista no se pierde.
      if (loadFailed.current) { loadFailed.current = false; setError("") }
    } catch (e) {
      if (alive.current && seq === sequence.current) {
        setItems([])
        setLoadedRange(null)
        loadFailed.current = true
        setError((e as Error).message)
      }
    }
  }, [base, schedule, date, todayMode, request])
  useEffect(() => {
    const t = setTimeout(() => void load(), 0)
    return () => clearTimeout(t)
  }, [load, enabled])
  useEffect(() => {
    const refreshAll = () => {
      void refresh()
      void load()
    }
    const timer = setInterval(refreshAll, 15000)
    window.addEventListener("focus", refreshAll)
    return () => {
      clearInterval(timer)
      window.removeEventListener("focus", refreshAll)
    }
  }, [refresh, load])
  function reset() {
    setDraft(null)
    setPreview(null)
    setOrganize(false)
    setConfirmed(false)
    setConflict(false)
    sectionHeading.current?.focus()
  }
  async function submit(command: FollowCommand, reconcile = false) {
    if (!allowed.current || busy) return
    setBusy(true)
    setError("")
    setNotice("")
    setPending(command)
    try {
      const save=async()=>{
        if(!evidence.length || !assistance) return request(base,command)
        const response=await assistance.request("",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({target:"follow",command,evidence})})
        const data=await response.json()
        if(!response.ok) throw Object.assign(Error(data.error),{status:response.status})
        return data
      }
      let data = reconcile ? await request(`${base}?operation=${command.operationId}`) : await save()
      if (data.pending) data = await save()
      followReceiptSchema.parse(data)
      if (!alive.current) return
      sequence.current++
      setItems([])
      setLoadedRange(null)
      setPending(null)
      reset()
      setSelected(command.scheduleId)
      setNotice(
        command.action === "activate"
          ? "Seguimiento organizado y compartido con el círculo."
          : "Declaración guardada y compartida con el círculo.",
      )
      await refresh()
    } catch (e) {
      if (alive.current) {
        setError((e as Error).message)
        if ((e as { status?: number }).status && (e as { status: number }).status < 500) {
          setPending(null)
          setConflict((e as { status: number }).status === 409)
        }
      }
    } finally {
      if (alive.current) setBusy(false)
    }
  }
  async function review() {
    if (!source) return
    // The alert sits at the top of the panel, far from this button: also focus the field it refers to.
    const focus = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus())
    if (!modeChosen) {
      setError("Elegí explícitamente cómo organizar el seguimiento.")
      focus("follow-mode")
      return
    }
    const problem = configProblem(config)
    if (problem) {
      setError(problem)
      if (problem === "Diferenciá cada ocasión.") focus("follow-slot-0")
      return
    }
    const command = {
      ...emptyCommand(),
      scheduleId:organizeId,
      instructionId: source.id,
      sourceVersion: source.current.version,
      expectedVersion: schedules.filter((s) => s.instructionId === source.id).length,
      config,
    }
    setBusy(true)
    setError("")
    try {
      const data = await request(base, { ...command, action: "preview" })
      if (alive.current) {
        setPreview(data.occasions)
        setDraft(command)
        setConfirmed(false)
      }
    } catch (e) {
      if (alive.current) setError((e as Error).message)
    } finally {
      if (alive.current) setBusy(false)
    }
  }
  function record(o: Occasion | null) {
    if (!schedule) return
    setEvidence([])
    const cmd = {
      ...emptyCommand(),
      action: o ? ("record" as const) : ("condition" as const),
      scheduleId: schedule.id,
      instructionId: schedule.instructionId,
      sourceVersion: schedule.sourceVersion,
      key: o?.key || null,
      expectedVersion: o?.version || 0,
      outcome: "done" as const,
      precision: "day" as const,
      date: o?.date || dayInZone(schedule.config.zone),
    }
    if (!o) cmd.key = cmd.operationId
    setDraft(cmd)
    setConfirmed(false)
    setConflict(false)
    setError("")
  }
  const pendingCount = schedule
    ? items.filter((o) => occasionState(o, schedule.config.zone, now) === "Pendiente").length
    : 0
  const ready = loadedRange?.schedule === selected && loadedRange?.day === date
  const counts = occasionCounts(items),
    dayItems = items.filter((o) => o.date === date)
  const locked = !enabled || busy || !!pending
  function selectInstruction(id:string) {
    setInstruction(id);setModeChosen(false);setEvidence([])
    const i=instructions.find(x=>x.id===id)
    setConfig({...initialConfig(),end:i?.current.content.medication?.endDate || null})
  }
  function selectMode(value:string) {
    const mode=value as ScheduleConfig["mode"]
    setModeChosen(true);setConfig(c=>({...c,mode,slots:["interval","conditional"].includes(mode)?[]:[{label:"Ocasión 1",time:null}],weekdays:[],hours:mode==="interval"?8:null,anchor:null}))
  }
  const allowedModes = source?.current.professionalSource?.field === "alarms" ? ["conditional"] : source?.current.professionalSource?.field === "followUp" ? ["once", "conditional"] : ["once", "daily", "weekly", "interval", "conditional"]
  const organizationFields:GuidedField[]=[
    {id:"instruction",label:"Indicación revisada",value:instruction,set:selectInstruction,required:true,options:instructions.filter(i=>i.current.state==="active" && (!i.deliveryStatus || i.deliveryStatus.state==="available")).map(i=>({value:i.id,label:`${instructionLabel(i.current.content, i.current.professionalSource)} · versión ${i.current.version}`}))},
    ...(source?[
      {id:"zone",label:"Zona horaria de organización",value:config.zone,set:(v:string)=>setConfig({...config,zone:v}),required:true,options:[{value:"America/Argentina/Tucuman",label:"Argentina · Tucumán"},{value:"America/Mexico_City",label:"México · Ciudad de México"},{value:"Europe/Madrid",label:"España · Madrid"},{value:"UTC",label:"UTC"}]},
      {id:"start",label:"Inicio del seguimiento",value:config.start,set:(v:string)=>setConfig({...config,start:v}),type:"date" as const,required:true,help:"Elegí explícitamente cuándo comienza esta organización. No reemplaza un inicio de tratamiento desconocido."},
      {id:"end",label:"Finalización inclusiva",value:config.end || "",set:(v:string)=>setConfig({...config,end:v || null}),type:"date" as const},
      {id:"mode",label:"Cómo organizar la pauta",value:modeChosen?config.mode:"",set:selectMode,required:true,options:[{value:"once",label:"Una ocasión puntual"},{value:"daily",label:"Ocasiones por día"},{value:"weekly",label:"Días de la semana"},{value:"interval",label:"Intervalo de horas"},{value:"conditional",label:"Cuando ocurre una condición"}].filter(o=>allowedModes.includes(o.value)),help:"Los horarios elegidos son organización familiar; no cambian la pauta recibida."},
      ...(["daily","weekly"].includes(config.mode)?[{id:"slots",label:"Cantidad de ocasiones por día",value:String(config.slots.length),set:(v:string)=>setConfig({...config,slots:Array.from({length:Number(v)},(_,i)=>config.slots[i] || {label:`Ocasión ${i+1}`,time:null})}),required:true,options:[1,2,3].map(n=>({value:String(n),label:`${n} por día`}))}]:[]),
      ...config.slots.flatMap((s,i)=>[
        {id:`slot.${i}.label`,label:`Momento u orden ${i+1}`,value:s.label,set:(v:string)=>setConfig({...config,slots:config.slots.map((slot,j)=>j===i?{...slot,label:v}:slot)}),max:80,required:true},
        {id:`slot.${i}.time`,label:`Hora de la ocasión ${i+1}`,value:s.time || "",set:(v:string)=>setConfig({...config,slots:config.slots.map((slot,j)=>j===i?{...slot,time:v || null}:slot)}),type:"time" as const,help:"Si solo se conoce mañana o noche, dejá la hora vacía. Podés dictar ocho dos puntos treinta como 08:30."},
      ]),
      ...(config.mode==="interval"?[
        {id:"hours",label:"Intervalo en horas",value:String(config.hours || ""),set:(v:string)=>setConfig({...config,hours:v?Number(v):null}),type:"number" as const,required:true},
        {id:"anchor",label:"Ancla con offset explícito",value:config.anchor || "",set:(v:string)=>setConfig({...config,anchor:v || null}),help:"Usá fecha y hora ISO con offset. No se asigna una hora por la cantidad de tomas."},
      ]:[]),
    ]:[]),
  ]
  const resultFields:GuidedField[]=draft && !organize ? [
    {id:"outcome",label:"Resultado declarado",value:draft.outcome || "withdraw",required:true,set:v=>{setConfirmed(false);setDraft({...draft,outcome:v==="withdraw"?null:v as "done"|"not_done",precision:v==="withdraw"?null:"day",date:v==="withdraw"?null:draft.date || date,at:null})},options:[{value:"done",label:"Realizada, según declaración"},{value:"not_done",label:"No realizada, según declaración"},...(draft.expectedVersion>0?[{value:"withdraw",label:"Retirar marca y conservar historia"}]:[])],help:"No se decide a partir de una nota. Elegí una declaración para esta única ocasión."},
    ...(draft.outcome?[{id:"date",label:"Día declarado",value:draft.date || "",set:(v:string)=>{setConfirmed(false);setDraft({...draft,date:v || null,precision:"day",at:null})},type:"date" as const,required:true}]:[]),
    {id:"note",label:"Motivo o nota de esta ocasión",value:draft.note || "",set:v=>{setConfirmed(false);setDraft({...draft,note:v || null})},max:1000},
  ]:[]
  return (
    <section className="care-follow" id="seguimiento" aria-label="Seguimiento cotidiano">
      <a className="care-back" href={`/cuidado/${patient.circleId}/avisos`}>Configurar mis recordatorios personales</a>
      <h2 ref={sectionHeading} tabIndex={-1} className="care-label">
        Hábitos de seguimiento
      </h2>
      <p className="care-note">
        Organización y resultados declarados por pacientes y cuidadores. No comprueban cumplimiento
        clínico.
      </p>
      <CareMessageAudio text={error || notice}/>
      {error && (
        <p className="care-alert" role="alert">
          {error}{" "}
          <button
            type="button"
            className="care-small-button"
            onClick={() => {
              void refresh()
              void load()
            }}
          >
            Actualizar
          </button>
        </p>
      )}
      {conflict && (
        <p className="care-alert" role="alert">
          Hay un conflicto. Cerrá esta revisión, actualizá y volvé a revisar el estado compartido
          antes de guardar.
        </p>
      )}
      {notice && (
        <p className="care-alert care-enabled" role="status">
          {notice}
        </p>
      )}
      {pending && (
        <div className="care-alert" role="status">
          <p>
            Resultado pendiente de comprobar. Conservamos la misma operación para evitar duplicados.
          </p>
          <button
            className="care-btn"
            disabled={!enabled || busy}
            onClick={() => void submit(pending, true)}
          >
            Comprobar resultado
          </button>
        </div>
      )}
      <fieldset disabled={locked}>
        {!organize && !draft && (
          <button
            className="care-btn care-btn-secondary"
            onClick={() => {
              setOrganize(true)
              setOrganizeId(crypto.randomUUID());setEvidence([])
              setInstruction("")
              setModeChosen(false)
              setConfig(initialConfig())
              setNotice("")
            }}
          >
            Organizar una indicación revisada
          </button>
        )}
        {organize && (
          <div className="care-instruction-form">
            <h3 ref={editorHeading} tabIndex={-1}>
              Organizar seguimiento
            </h3>
            <p>
              {patient.name} · {lugarDe(patient)}
            </p>
            {!preview && (
              <>
                <CareFieldGuide form="follow" draftId={organizeId} fields={organizationFields} revisionKey={JSON.stringify({instruction,config})} zone={config.zone} disabled={locked} onEvidence={r=>setEvidence(v=>[...v.filter(x=>x.operationId!==r.operationId),r])}/>
                <label>
                  Indicación revisada
                  <select
                    value={instruction}
                    onChange={(e) => {
                      setInstruction(e.target.value)
                      setModeChosen(false)
                      const i = instructions.find((x) => x.id === e.target.value)
                      setConfig({
                        ...initialConfig(),
                        end: i?.current.content.medication?.endDate || null,
                      })
                    }}
                  >
                    <option value="">Elegí una indicación</option>
                    {instructions
                      .filter((i) => i.current.state === "active" && (!i.deliveryStatus || i.deliveryStatus.state === "available"))
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {instructionLabel(i.current.content, i.current.professionalSource)} · v{i.current.version}
                        </option>
                      ))}
                  </select>
                </label>
                {source && (
                  <>
                    <InstructionSummary
                      content={source.current.content}
                      revision={source.current}
                    />
                    <p className="care-alert">
                      Los horarios de abajo son organización familiar. No modifican la pauta
                      recibida: {regimen(source.current.content)}. Si no conocés una pauta
                      apropiada, conservá la indicación como referencia sin activarla.
                    </p>
                    <label>
                      Zona horaria compartida (IANA)
                      <input
                        value={config.zone}
                        onChange={(e) => setConfig({ ...config, zone: e.target.value })}
                      />
                    </label>
                    <div className="care-form-grid">
                      <label>
                        Inicio del seguimiento
                        <input
                          type="date"
                          value={config.start}
                          onChange={(e) => setConfig({ ...config, start: e.target.value })}
                        />
                      </label>
                      <label>
                        Fin inclusivo (vacío: desconocido)
                        <input
                          type="date"
                          value={config.end || ""}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              end: e.target.value || null,
                            })
                          }
                        />
                      </label>
                    </div>
                    <label>
                      Organización declarada
                      <select
                        id="follow-mode"
                        value={modeChosen ? config.mode : ""}
                        onChange={(e) => {
                          setModeChosen(true)
                          const mode = e.target.value as ScheduleConfig["mode"]
                          setConfig({
                            ...config,
                            mode,
                            slots: ["interval", "conditional"].includes(mode)
                              ? []
                              : [{ label: "Ocasión 1", time: null }],
                            weekdays: [],
                            hours: mode === "interval" ? 8 : null,
                            anchor: null,
                          })
                        }}
                      >
                        <option value="" disabled>
                          Elegí cómo organizarla
                        </option>
                        <option value="once" disabled={!allowedModes.includes("once")}>Una ocasión puntual</option>
                        <option value="daily" disabled={!allowedModes.includes("daily")}>Una, dos o tres ocasiones por día</option>
                        <option value="weekly" disabled={!allowedModes.includes("weekly")}>Días específicos de la semana</option>
                        <option value="interval" disabled={!allowedModes.includes("interval")}>Intervalo de horas transcurridas</option>
                        <option value="conditional">Cuando ocurre una condición</option>
                      </select>
                    </label>
                    {config.mode === "interval" && (
                      <>
                        <label>
                          Cada cuántas horas
                          <input
                            type="number"
                            min="1"
                            max="168"
                            value={config.hours || ""}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                hours: Number(e.target.value),
                              })
                            }
                          />
                        </label>
                        <label>
                          Ancla con offset explícito
                          <input
                            placeholder="2026-10-14T08:00:00-03:00"
                            value={config.anchor || ""}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                anchor: e.target.value || null,
                              })
                            }
                          />
                        </label>
                        <p className="care-note">
                          El día local del ancla debe coincidir con el inicio. Cada 12 horas es
                          distinto de dos veces al día.
                        </p>
                      </>
                    )}
                    {config.mode === "conditional" && (
                      <p className="care-note">
                        No se generan obligaciones diarias. Vas a declarar cada ocasión cuando
                        informes que ocurrió la condición.
                      </p>
                    )}
                    {config.mode === "weekly" && (
                      <div className="care-card-actions">
                        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d, i) => (
                          <label key={d}>
                            <input
                              type="checkbox"
                              checked={config.weekdays.includes(i + 1)}
                              onChange={(e) =>
                                setConfig({
                                  ...config,
                                  weekdays: e.target.checked
                                    ? [...config.weekdays, i + 1]
                                    : config.weekdays.filter((n) => n !== i + 1),
                                })
                              }
                            />
                            {d}
                          </label>
                        ))}
                      </div>
                    )}
                    {config.slots.map((slot, i) => (
                      <div className="care-form-grid" key={i}>
                        <label>
                          Momento u orden {i + 1}
                          <input
                            id={`follow-slot-${i}`}
                            value={slot.label}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                slots: config.slots.map((s, j) =>
                                  j === i ? { ...s, label: e.target.value } : s,
                                ),
                              })
                            }
                          />
                        </label>
                        <label>
                          Hora conocida (opcional)
                          <input
                            type="time"
                            value={slot.time || ""}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                slots: config.slots.map((s, j) =>
                                  j === i ? { ...s, time: e.target.value || null } : s,
                                ),
                              })
                            }
                          />
                        </label>
                      </div>
                    ))}
                    {["daily", "weekly"].includes(config.mode) && (
                      <div className="care-card-actions">
                        {[1, 2, 3].map((n) => (
                          <button
                            key={n}
                            type="button"
                            className="care-small-button"
                            aria-pressed={config.slots.length === n}
                            onClick={() =>
                              setConfig({
                                ...config,
                                slots: Array.from(
                                  { length: n },
                                  (_, i) =>
                                    config.slots[i] || {
                                      label: `Ocasión ${i + 1}`,
                                      time: null,
                                    },
                                ),
                              })
                            }
                          >
                            {n} por día
                          </button>
                        ))}
                      </div>
                    )}
                    <button className="care-btn" onClick={() => void review()}>
                      Revisar próximas ocasiones
                    </button>
                    {/* Visible next to the button too; the alert at the top already announces it (HAL-C06). */}
                    {error && <p aria-hidden="true" className="care-alert">{error}</p>}
                  </>
                )}
              </>
            )}
            {preview && draft && (
              <>
                <CareReader label="Escuchar organización y vista previa" enabled={!locked} sections={[{title:"Organización familiar a confirmar",lines:[`${patient.name}. ${lugarDe(patient)}. Indicación versión ${draft.sourceVersion}.`,`Pauta recibida: ${source ? regimen(source.current.content):"No informada"}`,`Inicio de seguimiento: ${config.start}. Fin inclusivo: ${config.end || "Desconocido"}. Zona: ${config.zone}.`,"Los momentos y horas son elecciones para organizarse. No cambian la pauta recibida."]},{title:"Próximas ocasiones calculadas por el servidor",lines:preview.length?preview.map(o=>`${o.date}. ${o.label}. ${o.at || "Sin hora"}. ${o.anomaly?"Cancelada por hora ambigua o inexistente":""}`):["Sin ocasiones periódicas en estos siete días."]}]}/>
                <h4>Revisión antes de activar · versión {draft.sourceVersion}</h4>
                {source && (
                  <InstructionSummary content={source.current.content} revision={source.current} />
                )}
                <p>
                  {config.zone} · {config.start} → {config.end || "sin fin conocido"}
                </p>
                <p className="care-note">
                  Vista previa de siete días desde el inicio. Horas ambiguas o inexistentes se
                  cancelan, sin moverlas. Un reemplazo retira el seguimiento anterior desde el nuevo
                  inicio.
                </p>
                {preview.length ? (
                  <ul>
                    {preview.map((o, i) => (
                      <li key={i}>
                        {o.date} · {o.label}
                        {o.anomaly ? " · Cancelada: hora ambigua/inexistente" : ""}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Sin ocasiones periódicas en estos siete días.</p>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  Revisé paciente, pauta y organización familiar.
                </label>
                <button
                  className="care-btn"
                  disabled={!confirmed || conflict}
                  onClick={() => void submit(draft)}
                >
                  Confirmar seguimiento
                </button>
                <button
                  className="care-small-button"
                  onClick={() => {
                    setPreview(null)
                    setDraft(null)
                    setConflict(false)
                  }}
                >
                  Volver a organizar
                </button>
              </>
            )}
            <button className="care-small-button" onClick={reset}>
              Cancelar organización
            </button>
          </div>
        )}
        {schedules.length > 0 && (
          <>
            <label>
              Seguimiento de la indicación
              <select
                value={selected}
                disabled={!!draft || organize}
                onChange={(e) => {
                  setSelected(e.target.value)
                  setTodayMode(true)
                  setItems([])
                  setLoadedRange(null)
                }}
              >
                {schedules.map((s) => (
                  <option value={s.id} key={s.id}>
                    {instructionLabel(s.source.content, s.source.professionalSource)} · v{s.sourceVersion} · desde{" "}
                    {careDate(s.config.start)}
                    {s.closedAt ? " · cerrado" : ""}
                  </option>
                ))}
              </select>
            </label>
            {schedule && (
              <>
                <CareCoordination key={schedule.id} patient={patient} enabled={enabled} onDenied={onDenied} schedule={schedule}/>
                <p className="care-note">
                  {schedule.config.zone} · Organización de {schedule.name}.{" "}
                  {schedule.closedAt &&
                    `${closureReason(schedule.reason)}. Efecto: ${sentence(followTimestamp(schedule.closedAt, schedule.config.zone))} Revisá un nuevo seguimiento para reiniciar.`}
                </p>
                <details className="care-history">
                  <summary>Pauta de origen · versión {schedule.sourceVersion}</summary>
                  <InstructionSummary
                    content={schedule.source.content}
                    revision={schedule.source}
                  />
                </details>
                <div className="care-card-actions">
                  <button
                    className="care-small-button"
                    onClick={() => {
                      setTodayMode(false)
                      setDate(shiftDay(date, -1))
                    }}
                  >
                    ← Día anterior
                  </button>
                  <button
                    className="care-small-button"
                    onClick={() => {
                      setTodayMode(true)
                      setDate(dayInZone(schedule.config.zone))
                    }}
                  >
                    Hoy
                  </button>
                  <button
                    className="care-small-button"
                    onClick={() => {
                      setTodayMode(false)
                      setDate(shiftDay(date, 1))
                    }}
                  >
                    Día siguiente →
                  </button>
                </div>
                <label>
                  Fecha en la zona del seguimiento
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => {
                      if (e.target.value) {
                        setTodayMode(false)
                        setDate(e.target.value)
                      }
                    }}
                  />
                </label>
                {!ready && !error && (
                  <p role="status" className="care-note">
                    Comprobando ocasiones…
                  </p>
                )}
                <div hidden={!ready}>
                  <div className="care-card care-follow-summary">
                    <h3>Cobertura de registro</h3>
                    <p className="care-note">Para la indicación seleccionada</p>
                    <p>
                      {date ? careDate(shiftDay(date, -6)) : ""} al {careDate(date)} ·{" "}
                      {counts.coverage === null ? "Sin ocasiones" : `${counts.coverage}%`}
                    </p>
                    <progress
                      aria-label="Cobertura del registro de siete días"
                      max="100"
                      value={counts.coverage || 0}
                    />
                    <p className="care-note">
                      {counts.done + counts.notDone} declaraciones / {counts.applicable} ocasiones
                      aplicables. {counts.done} realizadas · {counts.notDone} no realizadas ·{" "}
                      {counts.missing - pendingCount} sin registro · {pendingCount} pendientes ·{" "}
                      {counts.cancelled} canceladas.
                    </p>
                  </div>
                  <div className="care-seven-days" aria-label="Historial de siete días">
                    {date &&
                      Array.from({ length: 7 }, (_, i) => shiftDay(date, i - 6)).map((d) => {
                        const c = occasionCounts(items.filter((o) => o.date === d))
                        return (
                          <button
                            type="button"
                            key={d}
                            className="care-small-button"
                            onClick={() => {
                              setTodayMode(false)
                              setDate(d)
                            }}
                            aria-label={`${d}: ${c.done + c.notDone} registros de ${c.applicable}`}
                          >
                            <span>{careDate(d).slice(0, 5)}</span>
                            <strong>
                              {c.applicable ? `${c.done + c.notDone}/${c.applicable}` : "—"}
                            </strong>
                          </button>
                        )
                      })}
                  </div>
                  {!dayItems.length && (
                    <p className="care-note">
                      Sin ocasiones para esta fecha. Esto no indica cumplimiento ni incumplimiento.
                    </p>
                  )}
                  {dayItems.map((o) => (
                    <article className="care-card care-follow-occasion" key={o.key}>
                      <CareReader label="Escuchar ocasión y resultado" enabled={enabled && ready} sections={[{title:"Ocasión del paciente",lines:[`${patient.name}. ${instructionTitle(schedule.source.content)}. Pauta: ${regimen(schedule.source.content)}.`,`Fecha prevista ${careDate(o.date)}. ${o.label}. Zona ${schedule.config.zone}. ${o.at ? followTimestamp(o.at, schedule.config.zone) : "Sin hora conocida"}.`,occasionState(o,schedule.config.zone,now),...(o.coordination?.map(p=>`Coordinación aceptada por ${p.name}, desde ${followTimestamp(p.since, schedule.config.zone)} hasta ${sentence(followTimestamp(p.until, schedule.config.zone))} Sin hora prevista no se atribuye el día completo.`)||[]),...o.history.map(h=>`Versión ${h.version}. ${h.outcome===null?"Marca retirada":h.outcome==="done"?"Realizada declarada":"No realizada declarada"}. Día declarado ${careDate(h.date) || "No informado"}. ${h.at ? followTimestamp(h.at, schedule.config.zone) : "Sin hora declarada"}. ${h.note || "Sin nota"}. Registró ${h.name} el ${sentence(followTimestamp(h.recordedAt, schedule.config.zone))}`)]}]}/>
                      <div className="care-follow-head">
                        <span className="care-occasion-mark" aria-hidden="true">
                          {o.cancelled
                            ? "—"
                            : o.history[0]?.outcome === "done"
                              ? "✓"
                              : o.history[0]?.outcome === "not_done"
                                ? "×"
                                : "○"}
                        </span>
                        <div>
                          <h3>{o.label}</h3>
                          <p>{occasionState(o, schedule.config.zone, now)}</p>
                        </div>
                      </div>
                      {o.coordination && <div className="care-note">
                        <strong>Coordinación de esta ocasión</strong>
                        {!o.coordination.length ? <p>Sin responsabilidad aceptada para ese momento. No implica incumplimiento.</p> : <>
                          {!o.at && <p>Sin hora prevista: estos tramos se superponen con parte del día, no atribuyen el día completo.</p>}
                          {o.coordination.map(p=><p key={p.member+p.since}>Se ocupa: {p.name} · vínculo {p.member.slice(0,8)}. Desde {followTimestamp(p.since,schedule.config.zone)} hasta {followTimestamp(p.until,schedule.config.zone)} (fin exclusivo).</p>)}
                        </>}
                        <p>La persona que registra puede ser otra. Esto no demuestra quién realizó físicamente la acción.</p>
                      </div>}
                      {o.anomaly && (
                        <p className="care-alert">
                          Hora local ambigua o inexistente. Se requiere organización explícita; no
                          se movió la ocasión.
                        </p>
                      )}
                      {o.history[0] && (
                        <p className="care-note">
                          Registró {o.history[0].name} · cargó{" "}
                          {followTimestamp(o.history[0].recordedAt, schedule.config.zone)} ·{" "}
                          {o.history[0].outcome
                            ? `declaró ${careDate(o.history[0].date)}${o.history[0].at ? ` · ${followTimestamp(o.history[0].at, schedule.config.zone)}` : " (solo día)"}`
                            : "retiró la marca"}
                        </p>
                      )}
                      {o.history[0]?.note && <p className="care-literal">{o.history[0].note}</p>}
                      {(!o.cancelled || o.version > 0) && (
                        <button
                          className="care-small-button"
                          disabled={!!draft || organize}
                          onClick={() => record(o)}
                        >
                          {o.version ? "Consultar / corregir registro" : "Registrar lo ocurrido"}
                        </button>
                      )}
                      {o.history.length > 0 && (
                        <details className="care-history">
                          <summary>Historia de declaraciones ({o.history.length})</summary>
                          {o.history.map((h) => (
                            <p key={h.version} className="care-literal">
                              v{h.version} · {h.name} ·{" "}
                              {followTimestamp(h.recordedAt, schedule.config.zone)} ·{" "}
                              {h.outcome === "done"
                                ? "Realizada"
                                : h.outcome === "not_done"
                                  ? "No realizada"
                                  : "Retirada"}{" "}
                              · {h.date || ""} {h.at || ""} · {h.note || "Sin nota"}
                            </p>
                          ))}
                        </details>
                      )}
                    </article>
                  ))}
                </div>
                {schedule.config.mode === "conditional" && (
                  <button
                    className="care-btn care-btn-secondary"
                    disabled={!!draft || organize}
                    onClick={() => record(null)}
                  >
                    Informar que ocurrió la condición
                  </button>
                )}
              </>
            )}
          </>
        )}
        {!schedules.length && !organize && (
          <p className="care-note">
            No hay seguimiento organizado. Las indicaciones se conservan como referencia hasta que
            revises una organización.
          </p>
        )}
        {draft && !organize && schedule && (
          <div className="care-instruction-form" role="region" aria-label="Declarar lo ocurrido">
            <CareFieldGuide form="follow" draftId={schedule.id} fields={resultFields} revisionKey={JSON.stringify(draft)} zone={schedule.config.zone} disabled={locked} onEvidence={r=>setEvidence(v=>[...v.filter(x=>x.operationId!==r.operationId),r])}/>
            <CareReader label="Escuchar declaración antes de guardar" enabled={!locked} sections={[{title:"Declaración a confirmar",lines:[`${patient.name}. ${instructionTitle(schedule.source.content)}. Pauta: ${regimen(schedule.source.content)}.`,`Ocasión: ${items.find(o=>o.key===draft.key)?.label || "Condición declarada"}. Fecha prevista: ${items.find(o=>o.key===draft.key)?.date || draft.date}. Zona: ${schedule.config.zone}.`,`Resultado: ${draft.outcome===null?"Retirar marca":draft.outcome==="done"?"Realizada, según declaración":"No realizada, según declaración"}. Fecha declarada: ${draft.date || "No informada"}. ${draft.at || "No se informa hora"}.`,draft.note || "Sin nota.","Confirmar guarda solo esta ocasión. Una nota no declara cumplimiento."]}]}/>
            {draft.expectedVersion>0 && <CareProvenance target="follow" id={schedule.id} occasionKey={draft.key}/>}
            <h3 ref={editorHeading} tabIndex={-1}>
              {draft.expectedVersion ? "Corregir o retirar declaración" : "Registrar lo ocurrido"}
            </h3>
            <p>
              {patient.name} · {instructionTitle(schedule.source.content)} · {draft.key}
            </p>
            <p className="care-note">
              Versión esperada del resultado: {draft.expectedVersion}. Se conserva toda la historia.
              La nota queda en el círculo y no se envía a un médico.
            </p>
            <label>
              Resultado
              <select
                value={draft.outcome || "withdraw"}
                onChange={(e) => {
                  const outcome = e.target.value
                  setConfirmed(false)
                  setDraft({
                    ...draft,
                    outcome: outcome === "withdraw" ? null : (outcome as "done" | "not_done"),
                    precision: outcome === "withdraw" ? null : "day",
                    date: outcome === "withdraw" ? null : dayInZone(schedule.config.zone),
                    at: null,
                  })
                }}
              >
                <option value="done">Realizada, según declaración</option>
                <option value="not_done">No realizada, según declaración</option>
                {draft.expectedVersion > 0 && (
                  <option value="withdraw">Retirar marca (conservar historia)</option>
                )}
              </select>
            </label>
            {draft.outcome && (
              <>
                <button
                  className="care-small-button"
                  onClick={() => {
                    const instant = new Date()
                    setDraft({
                      ...draft,
                      outcome: "done",
                      precision: "instant",
                      date: dayInZone(schedule.config.zone, instant),
                      at: instant.toISOString(),
                    })
                    setConfirmed(false)
                  }}
                >
                  Realizada ahora
                </button>
                <label>
                  Precisión conocida
                  <select
                    value={draft.precision || "day"}
                    onChange={(e) => {
                      setDraft({
                        ...draft,
                        precision: e.target.value as "day" | "instant",
                        at: null,
                      })
                      setConfirmed(false)
                    }}
                  >
                    <option value="day">Solo conozco el día</option>
                    <option value="instant">Conozco fecha y hora con offset</option>
                  </select>
                </label>
                <label>
                  Día declarado
                  <input
                    type="date"
                    value={draft.date || ""}
                    onChange={(e) => {
                      setDraft({ ...draft, date: e.target.value })
                      setConfirmed(false)
                    }}
                  />
                </label>
                {draft.precision === "instant" && (
                  <label>
                    Instante declarado (con offset)
                    <input
                      placeholder="2026-10-14T08:00:00-03:00"
                      value={draft.at || ""}
                      onChange={(e) => {
                        setDraft({ ...draft, at: e.target.value })
                        setConfirmed(false)
                      }}
                    />
                  </label>
                )}
              </>
            )}
            <label>
              Motivo o nota de esta ocasión (opcional)
              <textarea
                maxLength={1000}
                value={draft.note || ""}
                onChange={(e) => {
                  setDraft({ ...draft, note: e.target.value || null })
                  setConfirmed(false)
                }}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              Confirmo esta declaración y su fecha; no reemplaza una revisión médica.
            </label>
            <button
              className="care-btn"
              disabled={!confirmed || conflict}
              onClick={() => void submit(draft)}
            >
              Guardar declaración
            </button>
            {error && <p aria-hidden="true" className="care-alert">{error}</p>}
            {conflict && (
              <p className="care-alert">
                Otra persona o un cambio de pauta modificó el resultado. Cerrá esta revisión,
                actualizá y volvé a abrir la ocasión para comparar antes de confirmar.
              </p>
            )}
            <button className="care-small-button" onClick={reset}>
              Cerrar sin guardar
            </button>
          </div>
        )}
      </fieldset>
    </section>
  )
}
