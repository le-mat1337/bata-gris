"use client"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { TimePicker } from "./time-picker"
import { Input } from "@/components/ui/input"
import { useWorkProtection } from "@/components/consultations/work-protection"
import { weeklyHoursDataSchema, type ScheduleData } from "@/lib/scheduling/contracts"
import { dateLabel, dayInZone, type Command } from "./schedule-utils"
import { confirmAction } from "@/components/ui/confirm-dialog"

const inputClass = "min-h-11 w-full rounded-lg border bg-white px-3 py-2"
const weekdays = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]
const weekOrder = [1, 2, 3, 4, 5, 6, 0]
type Interval = { weekday: number; from: string; until: string }
type Draft = { mode: "unrestricted" | "weekly"; intervals: Interval[]; expectedRules: { id: string; version: number }[] }
function rulesDraft(rules: ScheduleData["rules"]): Draft {
  return {
    mode: rules.length ? "weekly" : "unrestricted",
    intervals: rules.map(r => ({ weekday: r.weekday, from: r.start_time.slice(0, 5), until: r.end_time.slice(0, 5) })),
    expectedRules: rules.map(r => ({ id: r.id, version: r.version })),
  }
}
const fingerprint = (rules: Draft["expectedRules"]) => JSON.stringify([...rules].sort((a, b) => a.id.localeCompare(b.id)))

export function Availability({ data, day, disabled, command, onDirtyChange }: {
  data: ScheduleData; day: string; disabled: boolean; command: Command; onDirtyChange: (dirty: boolean) => void
}) {
  const [doctor, setDoctor] = useState(data.doctors.find(d => d.active)?.id ?? "")
  const [draft, setDraft] = useState<Draft | null>(null)
  const [duration, setDuration] = useState<number | null>(null)
  const [exceptionDirty, setExceptionDirty] = useState(false)
  const [exceptionKey, setExceptionKey] = useState(0)
  const [error, setError] = useState("")
  const [working, setWorking] = useState(false)
  const [preview, setPreview] = useState<{ kind: string; body: Record<string, unknown>; affected: { id: string; patient: string; day: string }[] } | null>(null)
  const rules = data.rules.filter(r => r.doctor_id === doctor)
  const current = rulesDraft(rules), value = draft ?? current
  const dirty = !!draft || duration !== null || exceptionDirty || !!preview
  const locked = disabled || working
  const stale = !!draft && fingerprint(draft.expectedRules) !== fingerprint(current.expectedRules)
  const today = dayInZone(data.hospital.zone)
  const specialDates = rules.some(r => r.valid_until || r.valid_from > today)
  useWorkProtection(dirty)
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false) }, [dirty, onDirtyChange])
  function edit(next: Partial<Draft>) { onDirtyChange(true); setDraft({ ...value, ...next }); setPreview(null); setError("") }
  async function discard() { return !dirty || await confirmAction({ title: "Tenés cambios sin guardar. ¿Querés descartarlos?", confirmLabel: "Descartar cambios", tone: "danger" }) }
  async function save(kind: string, body: Record<string, unknown>) {
    if (await command(kind, body)) {
      if (kind === "weekly_hours") setDraft(null)
      if (kind === "exception") { setExceptionDirty(false); setExceptionKey(k => k + 1) }
      setPreview(null)
    }
  }
  async function propose(kind: string, body: Record<string, unknown>) {
    setWorking(true); setError(""); setPreview(null)
    try {
      const response = await fetch("/api/scheduling?preview=1", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operationId: crypto.randomUUID(), kind, data: body }), signal: AbortSignal.timeout(15000) })
      const result = await response.json()
      if (!response.ok) throw Error(result.error || "No se pudo comprobar el cambio")
      if (result.affected.length || (kind === "weekly_hours" && specialDates)) setPreview({ kind, body, affected: result.affected })
      else await save(kind, body)
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo comprobar el cambio") }
    finally { setWorking(false) }
  }
  return <section className="space-y-6">
    {data.doctors.length > 1 && <label className="block text-sm font-medium">Médico
      <select className={inputClass} value={doctor} disabled={locked} onChange={async e => {
        const next = e.target.value
        if (!(await discard())) return
        setDoctor(next); setDraft(null); setDuration(null); setExceptionDirty(false); setExceptionKey(k => k + 1); setPreview(null); setError("")
      }}>{data.doctors.map(d => <option key={d.id} value={d.id} disabled={!d.active}>{d.name}</option>)}</select>
    </label>}
    <form className="space-y-4" onSubmit={e => {
      e.preventDefault()
      const body = { ...value, id: crypto.randomUUID(), doctorId: doctor, intervals: value.mode === "weekly" ? value.intervals : [] }
      const parsed = weeklyHoursDataSchema.safeParse(body)
      if (!parsed.success) { setError(parsed.error.issues[0].message); return }
      void propose("weekly_hours", parsed.data)
    }}>
      <fieldset className="space-y-3" disabled={locked || !!preview}>
        <legend className="mb-2 font-semibold">Días y horarios de atención</legend>
        <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${value.mode === "unrestricted" ? "border-indigo-400 bg-indigo-50" : "bg-white"}`}>
          <input className="mt-1" type="radio" name="hours-mode" checked={value.mode === "unrestricted"} onChange={() => edit({ mode: "unrestricted" })} />
          <span><strong className="block text-sm">Cualquier día y horario</strong><span className="block text-sm text-muted-foreground">Podés dar turnos todos los días. Se respetan las ausencias y los turnos ya ocupados.</span></span>
        </label>
        <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${value.mode === "weekly" ? "border-indigo-400 bg-indigo-50" : "bg-white"}`}>
          <input className="mt-1" type="radio" name="hours-mode" checked={value.mode === "weekly"} onChange={() => edit({ mode: "weekly" })} />
          <span><strong className="block text-sm">Configurar horarios semanales</strong><span className="block text-sm text-muted-foreground">Elegí los días y horarios en los que atiende el médico.</span></span>
        </label>
        {value.mode === "weekly" && <>
          <p className="text-sm text-muted-foreground">Estos horarios se repiten cada semana desde hoy. Los días desactivados quedan sin atención habitual.</p>
          <div className="divide-y rounded-xl border bg-white">
            {weekOrder.map(weekday => {
              const intervals = value.intervals.map((r, index) => ({ ...r, index })).filter(r => r.weekday === weekday)
              return <div key={weekday} className="space-y-3 p-3">
                <label className="flex items-center justify-between text-sm font-semibold">
                  <span>{weekdays[weekday]}</span>
                  <input type="checkbox" className="h-5 w-5 accent-indigo-600" aria-label={`${weekdays[weekday]}: atiende`} checked={intervals.length > 0} onChange={e => edit({ intervals: e.target.checked ? [...value.intervals, { weekday, from: "09:00", until: "13:00" }] : value.intervals.filter(r => r.weekday !== weekday) })} />
                </label>
                {!intervals.length && <p className="text-xs text-muted-foreground">Sin atención habitual</p>}
                {intervals.map((r, i) => <div key={r.index} className="flex flex-wrap items-end gap-2">
                  <label className="min-w-0 flex-1 text-xs">Desde<TimePicker label={`${weekdays[weekday]}: desde ${i + 1}`} value={r.from} disabled={locked || !!preview} onChange={from => edit({ intervals: value.intervals.map((v, j) => j === r.index ? { ...v, from } : v) })} /></label>
                  <label className="min-w-0 flex-1 text-xs">Hasta<TimePicker label={`${weekdays[weekday]}: hasta ${i + 1}`} value={r.until} disabled={locked || !!preview} onChange={until => edit({ intervals: value.intervals.map((v, j) => j === r.index ? { ...v, until } : v) })} /></label>
                  <Button type="button" variant="ghost" size="sm" aria-label={`Quitar horario ${i + 1} del ${weekdays[weekday]}`} onClick={() => edit({ intervals: value.intervals.filter((_, j) => j !== r.index) })}>Quitar</Button>
                </div>)}
                {intervals.length > 0 && intervals.length < 8 && <Button type="button" variant="ghost" size="sm" onClick={() => edit({ intervals: [...value.intervals, { weekday, from: "16:00", until: "20:00" }] })}>Agregar otro horario del {weekdays[weekday].toLowerCase()}</Button>}
              </div>
            })}
          </div>
        </>}
        {specialDates && <details className="rounded-lg border border-amber-200 p-3 text-sm"><summary>Hay horarios con fechas específicas</summary><p className="my-2">Al guardar se reemplazarán por la semana habitual desde hoy.</p>{rules.map(r => <p key={r.id}>{weekdays[r.weekday]} {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)} · desde {r.valid_from}{r.valid_until ? ` hasta ${r.valid_until}` : ""}</p>)}</details>}
        <Button type="submit" disabled={!draft || stale}>Guardar horarios</Button>
      </fieldset>
    </form>
    {stale && <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm"><p>Los horarios cambiaron en otra sesión. Tu edición sigue acá; cargá la versión guardada antes de volver a editar.</p><Button variant="outline" disabled={locked} onClick={async () => { if (await discard()) { setDraft(null); setPreview(null); setError("") } }}>Cargar horarios guardados</Button></div>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {preview && <div role="region" aria-label="Revisión de horarios" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
      <h3 className="font-semibold">Revisar antes de guardar</h3>
      {preview.affected.length > 0 && <><p className="text-sm">{preview.affected.length} turno(s) necesitan revisión con estos horarios. Las reservas se conservan.</p><ul className="space-y-1 text-sm">{preview.affected.map(a => <li key={a.id}>{dateLabel(a.day)} · {a.patient}</li>)}</ul></>}
      {preview.kind === "weekly_hours" && specialDates && <p className="text-sm">Los horarios con fechas específicas se reemplazarán desde hoy.</p>}
      <div className="flex flex-wrap gap-2"><Button disabled={locked || (preview.kind === "weekly_hours" && stale)} onClick={() => { setWorking(true); void save(preview.kind, preview.body).finally(() => setWorking(false)) }}>Confirmar y guardar</Button><Button variant="outline" disabled={locked} onClick={() => setPreview(null)}>Seguir editando</Button></div>
    </div>}
    <details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-semibold">Duración habitual del turno</summary>
      <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); setWorking(true); void command("duration", { id: crypto.randomUUID(), doctorId: doctor, minutes: duration ?? data.doctors.find(d => d.id === doctor)?.minutes ?? 30 }).then(ok => { if (ok) setDuration(null) }).finally(() => setWorking(false)) }}>
        <label className="text-sm">Minutos<Input type="number" min={5} max={480} value={duration ?? data.doctors.find(d => d.id === doctor)?.minutes ?? 30} onChange={e => setDuration(Number(e.target.value))} disabled={locked} required /></label><Button disabled={locked || duration === null}>Guardar duración</Button>
      </form>
    </details>
    <details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-semibold">Ausencias y cambios puntuales</summary>
      <p className="mt-3 text-sm text-muted-foreground">Para una fecha particular: indicar una ausencia o agregar horas de atención.</p>
      <div className="my-3 space-y-2">{data.exceptions.filter(r => r.doctor_id === doctor).map(r => <div key={r.id} className="rounded-lg border p-3 text-sm"><p>{dateLabel(r.day)} · {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)}</p><p>{r.kind === "blocked" ? "Ausencia" : "Atención adicional"}: {r.reason}</p><Button variant="ghost" disabled={locked || !!preview} onClick={() => void propose("remove_exception", { id: r.id, version: r.version, doctorId: doctor })}>Quitar cambio puntual</Button></div>)}</div>
      <form key={`${doctor}:${exceptionKey}`} className="space-y-3" onChange={() => setExceptionDirty(true)} onSubmit={e => {
        e.preventDefault(); const f = new FormData(e.currentTarget)
        void propose("exception", { id: crypto.randomUUID(), version: 0, doctorId: doctor, day: f.get("day"), from: f.get("from"), until: f.get("until"), type: f.get("type"), reason: f.get("reason") })
      }}><fieldset disabled={locked || !!preview} className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Cambio<select name="type" className={inputClass}><option value="blocked">El médico no atiende</option><option value="open">Agregar horas de atención</option></select></label>
        <label className="text-sm">Fecha<Input type="date" name="day" defaultValue={day} required /></label>
        <label className="text-sm">Desde<TimePicker label="Desde del cambio puntual" name="from" defaultValue="09:00" disabled={locked || !!preview} onChange={() => { onDirtyChange(true); setExceptionDirty(true) }} /></label>
        <label className="text-sm">Hasta<TimePicker label="Hasta del cambio puntual" name="until" defaultValue="13:00" disabled={locked || !!preview} onChange={() => { onDirtyChange(true); setExceptionDirty(true) }} /></label>
        <label className="text-sm sm:col-span-2">Motivo<Input name="reason" maxLength={300} required /></label><Button>Guardar cambio puntual</Button>
      </fieldset></form>
    </details>
  </section>
}
