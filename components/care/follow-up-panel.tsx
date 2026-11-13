"use client"
import { careDateTime, sentence } from "@/lib/care/datetime"
import { CareCoordination } from "./coordination-panel"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { regimen, type CareInstruction } from "@/lib/care/instructions"
import { capitalize, formatDateTime, formatDay, weekdayNames } from "@/lib/i18n/format"
import {
  configProblem,
  dayInZone,
  shiftDay,
  followListSchema,
  followReadSchema,
  followReceiptSchema,
  closureReason,
  occasionCounts,
  occasionLabel,
  occasionState,
  occasionStatus,
  slotLabel,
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
import { ZONES, zoneLabel } from "./proto/habit-confirm"
import { lugarDe } from "@/lib/care/personal"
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
  slots: [{ label: slotLabel(1), time: null }],
  weekdays: [],
  hours: null,
  anchor: null,
})
// Códigos de care_follow_command → clave de careFollowUp.codes.
const errors = {
  source_frequency: "sourceFrequency",
  duration_incomplete: "durationIncomplete",
  restart_tomorrow: "restartTomorrow",
  treatment_end: "treatmentEnd",
  zone_conflict: "zoneConflict",
  cancelled: "cancelled",
  future_or_invalid: "futureOrInvalid",
} as const
// Días ISO 1 (lunes) a 7 (domingo), como los guarda la organización semanal.
const ISO_DAYS = [1, 2, 3, 4, 5, 6, 7]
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
  const t = useTranslations("careFollowUp.panel")
  const tf = useTranslations("careFollowUp")
  const ti = useTranslations("careInstructions")
  const td = useTranslations("careDeliveries")
  const tw = useTranslations("careWellbeing")
  const tc = useTranslations("common.errors")
  const locale = useLocale()
  const followTimestamp = (value: string, zone: string) => careDateTime(value, zone, locale)
  const careDate = (day: string | null | undefined) => formatDay(locale, day)
  // Día corto de la tira de siete días: «04/03» en español (como hasta ahora), «Mar 4» en inglés.
  const shortDay = (day: string) =>
    locale === "es-AR" ? careDate(day).slice(0, 5) : formatDateTime(locale, `${day}T12:00:00Z`, { month: "short", day: "numeric", timeZone: "UTC" })
  const weekdays = weekdayNames(locale, "short")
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
      if (!allowed.current) throw Error(t("waitAccess"))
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
      // Interno: el panel ya no está montado y nadie muestra este error.
      if (!alive.current) throw Error("stale-context")
      if (response.status === 401 || response.status === 404) {
        onDenied()
        throw Error(tc("accessUnavailable"))
      }
      const data = await response.json()
      if (!response.ok)
        throw Object.assign(
          Error(
            (Object.hasOwn(errors, data.code ?? "") ? tf(`codes.${errors[data.code as keyof typeof errors]}`) : "") ||
              data.error ||
              t("resultUnverified"),
          ),
          { status: response.status },
        )
      return data
    },
    [onDenied, t, tf, tc],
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
      setNotice(command.action === "activate" ? t("organizedNotice") : t("reportSavedNotice"))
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
      setError(t("chooseMode"))
      focus("follow-mode")
      return
    }
    const problem = configProblem(config)
    if (problem) {
      setError(tf(`configProblems.${problem}`))
      if (problem === "distinctSlots") focus("follow-slot-0")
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
    ? items.filter((o) => occasionStatus(o, schedule.config.zone, now) === "pending").length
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
    setModeChosen(true);setConfig(c=>({...c,mode,slots:["interval","conditional"].includes(mode)?[]:[{label:slotLabel(1),time:null}],weekdays:[],hours:mode==="interval"?8:null,anchor:null}))
  }
  const allowedModes = source?.current.professionalSource?.field === "alarms" ? ["conditional"] : source?.current.professionalSource?.field === "followUp" ? ["once", "conditional"] : ["once", "daily", "weekly", "interval", "conditional"]
  const organizationFields:GuidedField[]=[
    {id:"instruction",label:t("reviewedInstruction"),value:instruction,set:selectInstruction,required:true,options:instructions.filter(i=>i.current.state==="active" && (!i.deliveryStatus || i.deliveryStatus.state==="available")).map(i=>({value:i.id,label:t("fields.instructionOption",{label:instructionLabel(i.current.content, i.current.professionalSource, ti, td),version:i.current.version})}))},
    ...(source?[
      {id:"zone",label:t("fields.zone"),value:config.zone,set:(v:string)=>setConfig({...config,zone:v}),required:true,options:ZONES.map(([value])=>({value,label:zoneLabel(value,ti)}))},
      {id:"start",label:t("start"),value:config.start,set:(v:string)=>setConfig({...config,start:v}),type:"date" as const,required:true,help:t("fields.startHelp")},
      {id:"end",label:t("fields.end"),value:config.end || "",set:(v:string)=>setConfig({...config,end:v || null}),type:"date" as const},
      {id:"mode",label:t("fields.mode"),value:modeChosen?config.mode:"",set:selectMode,required:true,options:(["once","daily","weekly","interval","conditional"] as const).map(value=>({value,label:t(`fields.modes.${value}`)})).filter(o=>allowedModes.includes(o.value)),help:t("fields.modeHelp")},
      ...(["daily","weekly"].includes(config.mode)?[{id:"slots",label:t("fields.slots"),value:String(config.slots.length),set:(v:string)=>setConfig({...config,slots:Array.from({length:Number(v)},(_,i)=>config.slots[i] || {label:slotLabel(i+1),time:null})}),required:true,options:[1,2,3].map(n=>({value:String(n),label:t("perDay",{n})}))}]:[]),
      ...config.slots.flatMap((s,i)=>[
        {id:`slot.${i}.label`,label:t("slotLabel",{n:i+1}),value:occasionLabel(s.label,ti),set:(v:string)=>setConfig({...config,slots:config.slots.map((slot,j)=>j===i?{...slot,label:v}:slot)}),max:80,required:true},
        {id:`slot.${i}.time`,label:t("fields.slotTime",{n:i+1}),value:s.time || "",set:(v:string)=>setConfig({...config,slots:config.slots.map((slot,j)=>j===i?{...slot,time:v || null}:slot)}),type:"time" as const,help:t("fields.slotTimeHelp")},
      ]),
      ...(config.mode==="interval"?[
        {id:"hours",label:t("fields.hours"),value:String(config.hours || ""),set:(v:string)=>setConfig({...config,hours:v?Number(v):null}),type:"number" as const,required:true},
        {id:"anchor",label:t("anchor"),value:config.anchor || "",set:(v:string)=>setConfig({...config,anchor:v || null}),help:t("fields.anchorHelp")},
      ]:[]),
    ]:[]),
  ]
  const resultFields:GuidedField[]=draft && !organize ? [
    {id:"outcome",label:t("fields.outcome"),value:draft.outcome || "withdraw",required:true,set:v=>{setConfirmed(false);setDraft({...draft,outcome:v==="withdraw"?null:v as "done"|"not_done",precision:v==="withdraw"?null:"day",date:v==="withdraw"?null:draft.date || date,at:null})},options:[{value:"done",label:t("outcomes.done")},{value:"not_done",label:t("outcomes.notDone")},...(draft.expectedVersion>0?[{value:"withdraw",label:t("outcomes.withdrawAndKeep")}]:[])],help:t("fields.outcomeHelp")},
    ...(draft.outcome?[{id:"date",label:t("reportedDay"),value:draft.date || "",set:(v:string)=>{setConfirmed(false);setDraft({...draft,date:v || null,precision:"day",at:null})},type:"date" as const,required:true}]:[]),
    {id:"note",label:t("fields.note"),value:draft.note || "",set:v=>{setConfirmed(false);setDraft({...draft,note:v || null})},max:1000},
  ]:[]
  return (
    <section className="care-follow" id="seguimiento" aria-label={t("sectionLabel")}>
      <a className="care-back" href={`/cuidado/${patient.circleId}/avisos`}>{t("myReminders")}</a>
      <h2 ref={sectionHeading} tabIndex={-1} className="care-label">
        {t("title")}
      </h2>
      <p className="care-note">{t("intro")}</p>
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
            {t("refresh")}
          </button>
        </p>
      )}
      {conflict && (
        <p className="care-alert" role="alert">
          {t("conflict")}
        </p>
      )}
      {notice && (
        <p className="care-alert care-enabled" role="status">
          {notice}
        </p>
      )}
      {pending && (
        <div className="care-alert" role="status">
          <p>{t("pendingResult")}</p>
          <button
            className="care-btn"
            disabled={!enabled || busy}
            onClick={() => void submit(pending, true)}
          >
            {t("checkResult")}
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
            {t("organizeReviewed")}
          </button>
        )}
        {organize && (
          <div className="care-instruction-form">
            <h3 ref={editorHeading} tabIndex={-1}>
              {t("organizeTitle")}
            </h3>
            <p>
              {patient.name} · {lugarDe(patient, tw)}
            </p>
            {!preview && (
              <>
                <CareFieldGuide form="follow" draftId={organizeId} fields={organizationFields} revisionKey={JSON.stringify({instruction,config})} zone={config.zone} disabled={locked} onEvidence={r=>setEvidence(v=>[...v.filter(x=>x.operationId!==r.operationId),r])}/>
                <label>
                  {t("reviewedInstruction")}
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
                    <option value="">{t("chooseInstruction")}</option>
                    {instructions
                      .filter((i) => i.current.state === "active" && (!i.deliveryStatus || i.deliveryStatus.state === "available"))
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {instructionLabel(i.current.content, i.current.professionalSource, ti, td)} · v{i.current.version}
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
                    <p className="care-alert">{t("familyPlanAlert", { regimen: regimen(source.current.content, ti) })}</p>
                    <label>
                      {t("zoneIana")}
                      <input
                        value={config.zone}
                        onChange={(e) => setConfig({ ...config, zone: e.target.value })}
                      />
                    </label>
                    <div className="care-form-grid">
                      <label>
                        {t("start")}
                        <input
                          type="date"
                          value={config.start}
                          onChange={(e) => setConfig({ ...config, start: e.target.value })}
                        />
                      </label>
                      <label>
                        {t("endInclusive")}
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
                      {t("declaredPlan")}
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
                              : [{ label: slotLabel(1), time: null }],
                            weekdays: [],
                            hours: mode === "interval" ? 8 : null,
                            anchor: null,
                          })
                        }}
                      >
                        <option value="" disabled>
                          {t("chooseHow")}
                        </option>
                        <option value="once" disabled={!allowedModes.includes("once")}>{t("modes.once")}</option>
                        <option value="daily" disabled={!allowedModes.includes("daily")}>{t("modes.daily")}</option>
                        <option value="weekly" disabled={!allowedModes.includes("weekly")}>{t("modes.weekly")}</option>
                        <option value="interval" disabled={!allowedModes.includes("interval")}>{t("modes.interval")}</option>
                        <option value="conditional">{t("modes.conditional")}</option>
                      </select>
                    </label>
                    {config.mode === "interval" && (
                      <>
                        <label>
                          {t("everyHours")}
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
                          {t("anchor")}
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
                        <p className="care-note">{t("anchorNote")}</p>
                      </>
                    )}
                    {config.mode === "conditional" && (
                      <p className="care-note">{t("conditionalNote")}</p>
                    )}
                    {config.mode === "weekly" && (
                      <div className="care-card-actions">
                        {ISO_DAYS.map((n) => (
                          <label key={n}>
                            <input
                              type="checkbox"
                              checked={config.weekdays.includes(n)}
                              onChange={(e) =>
                                setConfig({
                                  ...config,
                                  weekdays: e.target.checked
                                    ? [...config.weekdays, n]
                                    : config.weekdays.filter((d) => d !== n),
                                })
                              }
                            />
                            {capitalize(locale, weekdays[n % 7])}
                          </label>
                        ))}
                      </div>
                    )}
                    {config.slots.map((slot, i) => (
                      <div className="care-form-grid" key={i}>
                        <label>
                          {t("slotLabel", { n: i + 1 })}
                          <input
                            id={`follow-slot-${i}`}
                            value={occasionLabel(slot.label, ti)}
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
                          {t("knownTime")}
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
                                      label: slotLabel(i + 1),
                                      time: null,
                                    },
                                ),
                              })
                            }
                          >
                            {t("perDay", { n })}
                          </button>
                        ))}
                      </div>
                    )}
                    <button className="care-btn" onClick={() => void review()}>
                      {t("reviewUpcoming")}
                    </button>
                    {/* Visible next to the button too; the alert at the top already announces it (HAL-C06). */}
                    {error && <p aria-hidden="true" className="care-alert">{error}</p>}
                  </>
                )}
              </>
            )}
            {preview && draft && (
              <>
                <CareReader label={t("reader.previewLabel")} enabled={!locked} sections={[{title:t("reader.planTitle"),lines:[t("reader.planPatient",{name:patient.name,place:lugarDe(patient, tw),version:draft.sourceVersion}),t("reader.received",{regimen:source ? regimen(source.current.content,ti):ti("summary.notInformedF")}),t("reader.range",{start:config.start,end:config.end || t("unknown"),zone:config.zone}),t("reader.choices")]},{title:t("reader.upcomingTitle"),lines:preview.length?preview.map(o=>t("reader.upcomingLine",{date:o.date,label:occasionLabel(o.label,ti),time:o.at || t("noTime"),anomaly:o.anomaly?"yes":"no"})):[t("noPeriodic")]}]}/>
                <h4>{t("reviewBeforeActivate", { version: draft.sourceVersion })}</h4>
                {source && (
                  <InstructionSummary content={source.current.content} revision={source.current} />
                )}
                <p>
                  {config.zone} · {config.start} → {config.end || t("noKnownEnd")}
                </p>
                <p className="care-note">{t("previewNote")}</p>
                {preview.length ? (
                  <ul>
                    {preview.map((o, i) => (
                      <li key={i}>
                        {o.date} · {occasionLabel(o.label, ti)}
                        {o.anomaly ? ` · ${t("anomalyShort")}` : ""}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{t("noPeriodic")}</p>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  {t("reviewedCheck")}
                </label>
                <button
                  className="care-btn"
                  disabled={!confirmed || conflict}
                  onClick={() => void submit(draft)}
                >
                  {t("confirmFollow")}
                </button>
                <button
                  className="care-small-button"
                  onClick={() => {
                    setPreview(null)
                    setDraft(null)
                    setConflict(false)
                  }}
                >
                  {t("reorganize")}
                </button>
              </>
            )}
            <button className="care-small-button" onClick={reset}>
              {t("cancelOrganize")}
            </button>
          </div>
        )}
        {schedules.length > 0 && (
          <>
            <label>
              {t("scheduleSelect")}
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
                    {t("scheduleOption", { label: instructionLabel(s.source.content, s.source.professionalSource, ti, td), version: s.sourceVersion, start: careDate(s.config.start), closed: s.closedAt ? "yes" : "no" })}
                  </option>
                ))}
              </select>
            </label>
            {schedule && (
              <>
                <CareCoordination key={schedule.id} patient={patient} enabled={enabled} onDenied={onDenied} schedule={schedule}/>
                <p className="care-note">
                  {schedule.config.zone} · {t("planBy", { name: schedule.name })}{" "}
                  {schedule.closedAt &&
                    t("closedNote", { reason: closureReason(schedule.reason, ti), effect: sentence(followTimestamp(schedule.closedAt, schedule.config.zone)) })}
                </p>
                <details className="care-history">
                  <summary>{t("originalDirections", { version: schedule.sourceVersion })}</summary>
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
                    {t("prevDay")}
                  </button>
                  <button
                    className="care-small-button"
                    onClick={() => {
                      setTodayMode(true)
                      setDate(dayInZone(schedule.config.zone))
                    }}
                  >
                    {t("today")}
                  </button>
                  <button
                    className="care-small-button"
                    onClick={() => {
                      setTodayMode(false)
                      setDate(shiftDay(date, 1))
                    }}
                  >
                    {t("nextDay")}
                  </button>
                </div>
                <label>
                  {t("dateInZone")}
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
                    {t("checking")}
                  </p>
                )}
                <div hidden={!ready}>
                  <div className="care-card care-follow-summary">
                    <h3>{t("coverage")}</h3>
                    <p className="care-note">{t("forSelected")}</p>
                    <p>
                      {t("coverageRange", {
                        from: date ? careDate(shiftDay(date, -6)) : "",
                        to: careDate(date),
                        coverage: counts.coverage === null ? t("noOccasions") : `${counts.coverage}%`,
                      })}
                    </p>
                    <progress
                      aria-label={t("coverageBar")}
                      max="100"
                      value={counts.coverage || 0}
                    />
                    <p className="care-note">
                      {t("countsNote", {
                        declared: counts.done + counts.notDone,
                        applicable: counts.applicable,
                        done: counts.done,
                        notDone: counts.notDone,
                        notLogged: counts.missing - pendingCount,
                        pending: pendingCount,
                        cancelled: counts.cancelled,
                      })}
                    </p>
                  </div>
                  <div className="care-seven-days" aria-label={t("sevenDays")}>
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
                            aria-label={t("dayButton", { day: d, declared: c.done + c.notDone, applicable: c.applicable })}
                          >
                            <span>{shortDay(d)}</span>
                            <strong>
                              {c.applicable ? `${c.done + c.notDone}/${c.applicable}` : "—"}
                            </strong>
                          </button>
                        )
                      })}
                  </div>
                  {!dayItems.length && (
                    <p className="care-note">{t("noOccasionsDay")}</p>
                  )}
                  {dayItems.map((o) => (
                    <article className="care-card care-follow-occasion" key={o.key}>
                      <CareReader label={t("reader.occasionLabel")} enabled={enabled && ready} sections={[{title:t("reader.occasionTitle"),lines:[t("reader.occasionPatient",{name:patient.name,title:instructionTitle(schedule.source.content,ti),regimen:regimen(schedule.source.content,ti)}),t("reader.occasionWhen",{date:careDate(o.date),label:occasionLabel(o.label,ti),zone:schedule.config.zone,time:o.at ? followTimestamp(o.at, schedule.config.zone) : t("noKnownTime")}),occasionState(o,schedule.config.zone,now,ti),...(o.coordination?.map(p=>t("reader.coordination",{name:p.name,since:followTimestamp(p.since, schedule.config.zone),until:sentence(followTimestamp(p.until, schedule.config.zone))}))||[]),...o.history.map(h=>t("reader.history",{version:h.version,outcome:h.outcome===null?"withdrawn":h.outcome==="done"?"done":"notDone",day:careDate(h.date) || ti("summary.notInformedM"),time:h.at ? followTimestamp(h.at, schedule.config.zone) : t("noReportedTime"),note:h.note || t("noNote"),name:h.name,at:sentence(followTimestamp(h.recordedAt, schedule.config.zone))}))]}]}/>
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
                          <h3>{occasionLabel(o.label, ti)}</h3>
                          <p>{occasionState(o, schedule.config.zone, now, ti)}</p>
                        </div>
                      </div>
                      {o.coordination && <div className="care-note">
                        <strong>{t("coordinationTitle")}</strong>
                        {!o.coordination.length ? <p>{t("noResponsibility")}</p> : <>
                          {!o.at && <p>{t("noTimeOverlap")}</p>}
                          {o.coordination.map(p=><p key={p.member+p.since}>{t("holderLine",{name:p.name,link:p.member.slice(0,8),since:followTimestamp(p.since,schedule.config.zone),until:followTimestamp(p.until,schedule.config.zone)})}</p>)}
                        </>}
                        <p>{t("recorderNote")}</p>
                      </div>}
                      {o.anomaly && (
                        <p className="care-alert">{t("anomalyNote")}</p>
                      )}
                      {o.history[0] && (
                        <p className="care-note">
                          {t("lastRecord", {
                            name: o.history[0].name,
                            at: followTimestamp(o.history[0].recordedAt, schedule.config.zone),
                            detail: o.history[0].outcome
                              ? t("declared", {
                                  date: careDate(o.history[0].date),
                                  known: o.history[0].at ? "yes" : "no",
                                  time: o.history[0].at ? followTimestamp(o.history[0].at, schedule.config.zone) : "",
                                })
                              : t("withdrewMark"),
                          })}
                        </p>
                      )}
                      {o.history[0]?.note && <p className="care-literal">{o.history[0].note}</p>}
                      {(!o.cancelled || o.version > 0) && (
                        <button
                          className="care-small-button"
                          disabled={!!draft || organize}
                          onClick={() => record(o)}
                        >
                          {o.version ? t("viewCorrect") : t("logWhatHappened")}
                        </button>
                      )}
                      {o.history.length > 0 && (
                        <details className="care-history">
                          <summary>{t("historyCount", { count: o.history.length })}</summary>
                          {o.history.map((h) => (
                            <p key={h.version} className="care-literal">
                              v{h.version} · {h.name} ·{" "}
                              {followTimestamp(h.recordedAt, schedule.config.zone)} ·{" "}
                              {h.outcome === "done"
                                ? t("outcomeShort.done")
                                : h.outcome === "not_done"
                                  ? t("outcomeShort.notDone")
                                  : t("outcomeShort.withdrawn")}{" "}
                              · {h.date || ""} {h.at || ""} · {h.note || t("noNote")}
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
                    {t("reportCondition")}
                  </button>
                )}
              </>
            )}
          </>
        )}
        {!schedules.length && !organize && (
          <p className="care-note">{t("noSchedules")}</p>
        )}
        {draft && !organize && schedule && (
          <div className="care-instruction-form" role="region" aria-label={t("reportRegion")}>
            <CareFieldGuide form="follow" draftId={schedule.id} fields={resultFields} revisionKey={JSON.stringify(draft)} zone={schedule.config.zone} disabled={locked} onEvidence={r=>setEvidence(v=>[...v.filter(x=>x.operationId!==r.operationId),r])}/>
            <CareReader label={t("reader.reportLabel")} enabled={!locked} sections={[{title:t("reader.reportTitle"),lines:[t("reader.occasionPatient",{name:patient.name,title:instructionTitle(schedule.source.content,ti),regimen:regimen(schedule.source.content,ti)}),t("reader.reportOccasion",{label:(()=>{const l=items.find(o=>o.key===draft.key)?.label;return l ? occasionLabel(l,ti) : t("declaredCondition")})(),date:items.find(o=>o.key===draft.key)?.date || draft.date || "",zone:schedule.config.zone}),t("reader.reportResult",{outcome:draft.outcome===null?"withdraw":draft.outcome==="done"?"done":"notDone",date:draft.date || ti("summary.notInformedF"),time:draft.at || t("noTimeGiven")}),draft.note || t("noNoteDot"),t("reader.reportOnly")]}]}/>
            {draft.expectedVersion>0 && <CareProvenance target="follow" id={schedule.id} occasionKey={draft.key}/>}
            <h3 ref={editorHeading} tabIndex={-1}>
              {draft.expectedVersion ? t("correctReport") : t("logWhatHappened")}
            </h3>
            <p>
              {patient.name} · {instructionTitle(schedule.source.content, ti)} · {draft.key}
            </p>
            <p className="care-note">{t("expectedVersion", { version: draft.expectedVersion })}</p>
            <label>
              {t("result")}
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
                <option value="done">{t("outcomes.done")}</option>
                <option value="not_done">{t("outcomes.notDone")}</option>
                {draft.expectedVersion > 0 && (
                  <option value="withdraw">{t("outcomes.withdrawKeep")}</option>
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
                  {t("doneNow")}
                </button>
                <label>
                  {t("precision")}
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
                    <option value="day">{t("precisionDay")}</option>
                    <option value="instant">{t("precisionInstant")}</option>
                  </select>
                </label>
                <label>
                  {t("reportedDay")}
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
                    {t("reportedInstant")}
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
              {t("noteOptional")}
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
              {t("confirmReport")}
            </label>
            <button
              className="care-btn"
              disabled={!confirmed || conflict}
              onClick={() => void submit(draft)}
            >
              {t("saveReport")}
            </button>
            {error && <p aria-hidden="true" className="care-alert">{error}</p>}
            {conflict && (
              <p className="care-alert">{t("resultConflict")}</p>
            )}
            <button className="care-small-button" onClick={reset}>
              {t("closeWithoutSaving")}
            </button>
          </div>
        )}
      </fieldset>
    </section>
  )
}
