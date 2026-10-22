"use client"
import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { AlertTriangle, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { DayInput, isCompleteDay } from "@/components/ui/day-input"
import { TimePicker } from "./time-picker"
import { useWorkProtection } from "@/components/consultations/work-protection"
import { weeklyHoursDataSchema, type ScheduleData } from "@/lib/scheduling/contracts"
import { dayInWords } from "@/lib/ui-patient"
import { cn } from "@/lib/utils"
import { dateLabel, dayInZone, type Command } from "./schedule-utils"
import { confirmAction } from "@/components/ui/confirm-dialog"

const weekdays = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]
const weekOrder = [1, 2, 3, 4, 5, 6, 0]
type Interval = { weekday: number; from: string; until: string }
type Draft = { mode: "unrestricted" | "weekly"; intervals: Interval[]; expectedRules: { id: string; version: number }[] }
function rulesDraft(rules: ScheduleData["rules"]): Draft {
  return {
    mode: rules.length ? "weekly" : "unrestricted",
    intervals: rules.map((r) => ({ weekday: r.weekday, from: r.start_time.slice(0, 5), until: r.end_time.slice(0, 5) })),
    expectedRules: rules.map((r) => ({ id: r.id, version: r.version })),
  }
}
const fingerprint = (rules: Draft["expectedRules"]) => JSON.stringify([...rules].sort((a, b) => a.id.localeCompare(b.id)))
const TABS = [
  ["semana", "Horario semanal"],
  ["ausencias", "Ausencias y cambios"],
] as const

function RadioCard({ name, checked, onChange, title, hint }: { name: string; checked: boolean; onChange: () => void; title: string; hint: string }) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-control border p-3", checked ? "border-brand bg-brand-soft" : "border-line-strong bg-surface")}>
      <input type="radio" name={name} className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" checked={checked} onChange={onChange} />
      <span>
        <span className="block text-body-sm font-semibold">{title}</span>
        <span className="block text-body-sm text-ink-muted">{hint}</span>
      </span>
    </label>
  )
}

/** Horarios y ausencias (rework L4): horario semanal y cambios puntuales en dos pestañas, con revisión de turnos afectados. */
export function Availability({
  data,
  day,
  disabled,
  command,
  onDirtyChange,
}: {
  data: ScheduleData
  day: string
  disabled: boolean
  command: Command
  onDirtyChange: (dirty: boolean) => void
}) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("semana")
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [doctor, setDoctor] = useState(data.doctors.find((d) => d.active)?.id ?? "")
  const [draft, setDraft] = useState<Draft | null>(null)
  const [duration, setDuration] = useState<number | null>(null)
  const [exceptionDirty, setExceptionDirty] = useState(false)
  const [exceptionKey, setExceptionKey] = useState(0)
  const [exDay, setExDay] = useState(day)
  const [exType, setExType] = useState<"blocked" | "open">("blocked")
  const [error, setError] = useState("")
  const [working, setWorking] = useState(false)
  const [preview, setPreview] = useState<{ kind: string; body: Record<string, unknown>; affected: { id: string; patient: string; day: string }[] } | null>(null)
  const rules = data.rules.filter((r) => r.doctor_id === doctor)
  const current = rulesDraft(rules),
    value = draft ?? current
  const dirty = !!draft || duration !== null || exceptionDirty || !!preview
  const locked = disabled || working
  const stale = !!draft && fingerprint(draft.expectedRules) !== fingerprint(current.expectedRules)
  const today = dayInZone(data.hospital.zone)
  const specialDates = rules.some((r) => r.valid_until || r.valid_from > today)
  const exceptions = data.exceptions.filter((r) => r.doctor_id === doctor)
  useWorkProtection(dirty)
  useEffect(() => {
    onDirtyChange(dirty)
    return () => onDirtyChange(false)
  }, [dirty, onDirtyChange])
  function edit(next: Partial<Draft>) {
    onDirtyChange(true)
    setDraft({ ...value, ...next })
    setPreview(null)
    setError("")
  }
  async function discard() {
    return !dirty || (await confirmAction({ title: "Tenés cambios sin guardar. ¿Querés descartarlos?", confirmLabel: "Descartar cambios", tone: "danger" }))
  }
  async function save(kind: string, body: Record<string, unknown>) {
    if (await command(kind, body)) {
      if (kind === "weekly_hours") setDraft(null)
      if (kind === "exception") {
        setExceptionDirty(false)
        setExceptionKey((k) => k + 1)
        setExDay(day)
        setExType("blocked")
      }
      setPreview(null)
    }
  }
  async function propose(kind: string, body: Record<string, unknown>) {
    setWorking(true)
    setError("")
    setPreview(null)
    try {
      const response = await fetch("/api/scheduling?preview=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: crypto.randomUUID(), kind, data: body }),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.error || "No se pudo comprobar el cambio")
      if (result.affected.length || (kind === "weekly_hours" && specialDates)) setPreview({ kind, body, affected: result.affected })
      else await save(kind, body)
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo comprobar el cambio")
    } finally {
      setWorking(false)
    }
  }
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return
    e.preventDefault()
    const next = tab === "semana" ? "ausencias" : "semana"
    setTab(next)
    tabRefs.current[next]?.focus()
  }
  const review = preview && (
    <div role="region" aria-label="Revisión de horarios" className="space-y-3 rounded-card border border-caution-border bg-caution-soft p-4">
      <h3 className="flex items-center gap-2 text-block">
        <AlertTriangle className="size-4 text-caution-ink" aria-hidden="true" />
        Revisá antes de guardar
      </h3>
      {preview.affected.length > 0 && (
        <>
          <p className="text-body-sm">
            {preview.affected.length === 1 ? "1 turno queda" : `${preview.affected.length} turnos quedan`} fuera del horario. Se conservan y quedan marcados para
            reprogramar.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-body-sm">
            {preview.affected.map((a) => (
              <li key={a.id} className="first-letter:uppercase">
                {dateLabel(a.day)} · {a.patient}
              </li>
            ))}
          </ul>
        </>
      )}
      {preview.kind === "weekly_hours" && specialDates && <p className="text-body-sm">Los horarios con fechas específicas se reemplazan desde hoy.</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={locked || (preview.kind === "weekly_hours" && stale)}
          onClick={() => {
            setWorking(true)
            void save(preview.kind, preview.body).finally(() => setWorking(false))
          }}
        >
          Confirmar y guardar
        </Button>
        <Button variant="outline" disabled={locked} onClick={() => setPreview(null)}>
          Seguir editando
        </Button>
      </div>
    </div>
  )
  return (
    <section className="space-y-6" aria-label="Horarios del médico">
      <div role="tablist" aria-label="Horarios del médico" className="flex gap-1 border-b border-line">
        {TABS.map(([key, label]) => {
          const on = tab === key
          return (
            <button
              key={key}
              ref={(n) => {
                tabRefs.current[key] = n
              }}
              id={`horarios-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="horarios-panel"
              tabIndex={on ? 0 : -1}
              onClick={() => setTab(key)}
              onKeyDown={onTabKey}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-body-sm font-semibold",
                on ? "border-brand text-brand-ink" : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              {label}
              {key === "ausencias" && exceptions.length > 0 && (
                <span className={cn("rounded-full px-2 text-meta font-bold tabular-nums", on ? "bg-brand text-white" : "bg-surface-muted text-ink-muted")}>{exceptions.length}</span>
              )}
            </button>
          )
        })}
      </div>
      <div id="horarios-panel" role="tabpanel" aria-labelledby={`horarios-tab-${tab}`} className="space-y-6">
        {data.doctors.length > 1 && (
          <div className="space-y-1.5">
            <label htmlFor="horarios-medico" className="block text-body-sm font-semibold">
              Médico
            </label>
            <NativeSelect
              id="horarios-medico"
              value={doctor}
              disabled={locked}
              onChange={async (e) => {
                const next = e.target.value
                if (!(await discard())) return
                setDoctor(next)
                setDraft(null)
                setDuration(null)
                setExceptionDirty(false)
                setExceptionKey((k) => k + 1)
                setPreview(null)
                setError("")
              }}
            >
              {data.doctors.map((d) => (
                <option key={d.id} value={d.id} disabled={!d.active}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        {error && (
          <p role="alert" className="text-body-sm text-danger-ink">
            {error}
          </p>
        )}
        {tab === "semana" ? (
          <>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                const body = { ...value, id: crypto.randomUUID(), doctorId: doctor, intervals: value.mode === "weekly" ? value.intervals : [] }
                const parsed = weeklyHoursDataSchema.safeParse(body)
                if (!parsed.success) {
                  setError(parsed.error.issues[0].message)
                  return
                }
                void propose("weekly_hours", parsed.data)
              }}
            >
              <fieldset className="space-y-2" disabled={locked || !!preview}>
                <legend className="mb-1 text-body-sm font-semibold">Cómo se dan los turnos</legend>
                <RadioCard
                  name="hours-mode"
                  checked={value.mode === "weekly"}
                  onChange={() => edit({ mode: "weekly" })}
                  title="Con horario semanal"
                  hint="Solo en los días y horas de abajo. Se respetan las ausencias."
                />
                <RadioCard
                  name="hours-mode"
                  checked={value.mode === "unrestricted"}
                  onChange={() => edit({ mode: "unrestricted" })}
                  title="Cualquier día y horario"
                  hint="Sin horario fijo. Se respetan las ausencias y los turnos ya dados."
                />
              </fieldset>
              {value.mode === "weekly" && (
                <fieldset disabled={locked || !!preview} className="space-y-2">
                  <legend className="sr-only">Días y horarios de atención</legend>
                  <p className="text-body-sm text-ink-muted">Se repiten cada semana desde hoy. Los días sin marcar quedan sin atención habitual.</p>
                  <ul className="divide-y divide-line rounded-card border border-line bg-surface px-4">
                    {weekOrder.map((weekday) => {
                      const intervals = value.intervals.map((r, index) => ({ ...r, index })).filter((r) => r.weekday === weekday)
                      const on = intervals.length > 0
                      return (
                        <li key={weekday} className="space-y-2 py-3">
                          <label className="flex min-h-11 items-center justify-between gap-3">
                            <span className="text-body font-semibold">{weekdays[weekday]}</span>
                            <span className="flex items-center gap-2 text-body-sm text-ink-muted">
                              {on ? "Atiende" : "No atiende"}
                              <input
                                type="checkbox"
                                role="switch"
                                className="size-5 accent-[var(--brand)]"
                                aria-label={`${weekdays[weekday]}: atiende`}
                                checked={on}
                                onChange={(e) =>
                                  edit({
                                    intervals: e.target.checked
                                      ? [...value.intervals, { weekday, from: "09:00", until: "13:00" }]
                                      : value.intervals.filter((r) => r.weekday !== weekday),
                                  })
                                }
                              />
                            </span>
                          </label>
                          {intervals.map((r, i) => (
                            <div key={r.index} className="flex flex-wrap items-end gap-2">
                              <div className="min-w-0 flex-1 space-y-1">
                                <span className="block text-meta text-ink-muted">Desde</span>
                                <TimePicker
                                  label={`${weekdays[weekday]}: desde ${i + 1}`}
                                  value={r.from}
                                  disabled={locked || !!preview}
                                  onChange={(from) => edit({ intervals: value.intervals.map((v, j) => (j === r.index ? { ...v, from } : v)) })}
                                />
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <span className="block text-meta text-ink-muted">Hasta</span>
                                <TimePicker
                                  label={`${weekdays[weekday]}: hasta ${i + 1}`}
                                  value={r.until}
                                  disabled={locked || !!preview}
                                  onChange={(until) => edit({ intervals: value.intervals.map((v, j) => (j === r.index ? { ...v, until } : v)) })}
                                />
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                tone="danger"
                                aria-label={`Quitar horario ${i + 1} del ${weekdays[weekday].toLowerCase()}`}
                                onClick={() => edit({ intervals: value.intervals.filter((_, j) => j !== r.index) })}
                              >
                                Quitar
                              </Button>
                            </div>
                          ))}
                          {on && intervals.length < 8 && (
                            <Button
                              type="button"
                              variant="ghost"
                              tone="brand"
                              className="-ml-3"
                              onClick={() => edit({ intervals: [...value.intervals, { weekday, from: "16:00", until: "20:00" }] })}
                            >
                              <Plus aria-hidden="true" />
                              Otro horario del {weekdays[weekday].toLowerCase()}
                            </Button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </fieldset>
              )}
              {specialDates && (
                <details className="rounded-control border border-caution-border p-3 text-body-sm">
                  <summary className="cursor-pointer font-semibold">Hay horarios con fechas específicas</summary>
                  <p className="my-2">Al guardar se reemplazan por la semana habitual desde hoy.</p>
                  {rules.map((r) => (
                    <p key={r.id}>
                      {weekdays[r.weekday]} {r.start_time.slice(0, 5)} a {r.end_time.slice(0, 5)} · desde el {dayInWords(r.valid_from)}
                      {r.valid_until ? ` hasta el ${dayInWords(r.valid_until)}` : ""}
                    </p>
                  ))}
                </details>
              )}
              {stale && (
                <div role="alert" className="space-y-2 rounded-card border border-caution-border bg-caution-soft p-3 text-body-sm">
                  <p>Los horarios cambiaron en otra sesión. Tu edición sigue acá; cargá la versión guardada antes de volver a editar.</p>
                  <Button
                    variant="outline"
                    disabled={locked}
                    onClick={async () => {
                      if (await discard()) {
                        setDraft(null)
                        setPreview(null)
                        setError("")
                      }
                    }}
                  >
                    Cargar horarios guardados
                  </Button>
                </div>
              )}
              {review}
              {!preview && (
                <Button type="submit" disabled={locked || !draft || stale}>
                  Guardar horario
                </Button>
              )}
            </form>
            <form
              className="space-y-2 border-t border-line pt-4"
              onSubmit={(e) => {
                e.preventDefault()
                setWorking(true)
                void command("duration", { id: crypto.randomUUID(), doctorId: doctor, minutes: duration ?? data.doctors.find((d) => d.id === doctor)?.minutes ?? 30 })
                  .then((ok) => {
                    if (ok) setDuration(null)
                  })
                  .finally(() => setWorking(false))
              }}
            >
              <label htmlFor="horarios-duracion" className="block text-body-sm font-semibold">
                Duración habitual de cada turno
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="horarios-duracion"
                  type="number"
                  min={5}
                  max={480}
                  className="w-24 tabular-nums"
                  value={duration ?? data.doctors.find((d) => d.id === doctor)?.minutes ?? 30}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  disabled={locked}
                  required
                />
                <span className="text-body-sm text-ink-muted">minutos</span>
                <Button variant="outline" disabled={locked || duration === null}>
                  Guardar duración
                </Button>
              </div>
            </form>
          </>
        ) : (
          <>
            <section aria-labelledby="horarios-proximos" className="space-y-2">
              <h3 id="horarios-proximos" className="text-block">
                Cambios puntuales
              </h3>
              {exceptions.length ? (
                <ul className="divide-y divide-line rounded-card border border-line bg-surface px-4">
                  {exceptions.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <p className="text-body font-semibold first-letter:uppercase">
                          {dateLabel(r.day)} · <span className="tabular-nums">{r.start_time.slice(0, 5)} a {r.end_time.slice(0, 5)}</span>
                        </p>
                        <p className="text-body-sm text-ink-muted">
                          {r.kind === "blocked" ? "No atiende" : "Atiende horas extra"} · {r.reason}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        tone="danger"
                        disabled={locked || !!preview}
                        onClick={() => void propose("remove_exception", { id: r.id, version: r.version, doctorId: doctor })}
                      >
                        Quitar<span className="sr-only"> el cambio del {dateLabel(r.day)}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-body-sm text-ink-muted">No hay ausencias ni cambios cargados.</p>
              )}
            </section>
            {review}
            <form
              key={`${doctor}:${exceptionKey}`}
              className="space-y-4 rounded-card border border-line p-4"
              onChange={() => setExceptionDirty(true)}
              onSubmit={(e) => {
                e.preventDefault()
                if (!isCompleteDay(exDay)) {
                  setError("Escribí una fecha completa: día, mes y año.")
                  return
                }
                const f = new FormData(e.currentTarget)
                void propose("exception", {
                  id: crypto.randomUUID(),
                  version: 0,
                  doctorId: doctor,
                  day: exDay,
                  from: f.get("from"),
                  until: f.get("until"),
                  type: exType,
                  reason: f.get("reason"),
                })
              }}
            >
              <h3 className="text-block">Agregar un cambio puntual</h3>
              <fieldset disabled={locked || !!preview} className="space-y-4">
                <div className="space-y-2" role="radiogroup" aria-label="Tipo de cambio">
                  <RadioCard name="exception-type" checked={exType === "blocked"} onChange={() => setExType("blocked")} title="No atiende" hint="Ausencia, licencia o congreso." />
                  <RadioCard name="exception-type" checked={exType === "open"} onChange={() => setExType("open")} title="Atiende horas extra" hint="Suma horas a un día puntual." />
                </div>
                <fieldset className="space-y-1.5">
                  <legend className="text-body-sm font-semibold">Fecha</legend>
                  <DayInput
                    id="cambio-fecha"
                    value={exDay}
                    onChange={(v) => {
                      setExDay(v)
                      setExceptionDirty(true)
                    }}
                    after={<p className="pb-2.5 text-body-sm text-ink-muted first-letter:uppercase">{isCompleteDay(exDay) ? dateLabel(exDay) : ""}</p>}
                  />
                </fieldset>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <span className="block text-body-sm font-semibold">Desde</span>
                    <TimePicker
                      label="Desde del cambio puntual"
                      name="from"
                      defaultValue="09:00"
                      disabled={locked || !!preview}
                      onChange={() => {
                        onDirtyChange(true)
                        setExceptionDirty(true)
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="block text-body-sm font-semibold">Hasta</span>
                    <TimePicker
                      label="Hasta del cambio puntual"
                      name="until"
                      defaultValue="13:00"
                      disabled={locked || !!preview}
                      onChange={() => {
                        onDirtyChange(true)
                        setExceptionDirty(true)
                      }}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="cambio-motivo" className="block text-body-sm font-semibold">
                    Motivo
                  </label>
                  <Input id="cambio-motivo" name="reason" maxLength={300} required placeholder="Por ejemplo: licencia" aria-describedby="cambio-motivo-ayuda" />
                  <p id="cambio-motivo-ayuda" className="text-body-sm text-ink-muted">
                    Sin información clínica.
                  </p>
                </div>
                <Button variant="outline">
                  <Plus aria-hidden="true" />
                  Guardar cambio
                </Button>
              </fieldset>
            </form>
          </>
        )}
      </div>
    </section>
  )
}
