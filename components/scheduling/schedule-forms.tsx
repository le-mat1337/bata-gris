"use client"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NewPatientModal } from "@/components/patients/new-patient-modal"
import type { ScheduleData, Appointment, FollowupRequest } from "@/lib/scheduling/contracts"
import { dateLabel, localTime, type Command } from "./schedule-utils"
const inputClass = "min-h-11 w-full rounded-lg border bg-white px-3 py-2"
const weekdays = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]
function PatientPicker({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (id: string) => void
  disabled: boolean
}) {
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState<{ id: string; full_name: string; dni: string | null }[]>([])
  const [error, setError] = useState("")
  const [selectedName, setSelectedName] = useState({ id: "", name: "" })
  useEffect(() => {
    if (!value) return
    const c = new AbortController()
    fetch(`/api/patients/${value}`, { signal: c.signal })
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw Error(d.error)
        setSelectedName({ id: value, name: d.patient.full_name })
      })
      .catch(() => {
        if (!c.signal.aborted) setError("Paciente no disponible")
      })
    return () => c.abort()
  }, [value])
  useEffect(() => {
    const c = new AbortController()
    const t = setTimeout(() => {
      fetch("/api/patients/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
        signal: c.signal,
      })
        .then(async (r) => {
          const d = await r.json()
          if (!r.ok) throw Error(d.error)
          setRows(d.patients)
          setError("")
        })
        .catch(() => {
          if (!c.signal.aborted) setError("No se pudieron buscar pacientes")
        })
    }, 250)
    return () => {
      clearTimeout(t)
      c.abort()
    }
  }, [query])
  return (
    <div className="space-y-2">
      {!value && (
        <label>
          Buscar paciente
          <Input
            value={query}
            disabled={disabled}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nombre o documento"
          />
        </label>
      )}
      {value ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3">
          <div>
            <span className="block text-xs text-indigo-600">Paciente seleccionado</span>
            <strong className="text-sm">
              {selectedName.id === value
                ? selectedName.name
                : (rows.find((r) => r.id === value)?.full_name ?? "Paciente seleccionado")}
            </strong>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => onChange("")}
          >
            Cambiar
          </Button>
        </div>
      ) : (
        <div
          className="max-h-52 overflow-y-auto rounded-xl border bg-white"
          role="group"
          aria-label="Resultados de pacientes"
        >
          {rows.map((r) => (
            <button
              type="button"
              key={r.id}
              disabled={disabled}
              onClick={() => onChange(r.id)}
              className="block w-full border-b px-3 py-3 text-left text-sm last:border-0 hover:bg-indigo-50 focus:bg-indigo-50"
            >
              <strong className="block">{r.full_name}</strong>
              <span className="text-xs text-muted-foreground">{r.dni || "Sin documento"}</span>
            </button>
          ))}
          {!rows.length && (
            <p className="p-3 text-sm text-muted-foreground">
              {query ? "No se encontraron pacientes." : "Buscá por nombre o documento."}
            </p>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
export function Booking({
  data,
  day,
  initialPatient,
  initialDoctor,
  initialStart,
  walkin = false,
  appointment,
  request,
  sourceConsultationId,
  disabled,
  command,
  onClose,
}: {
  data: ScheduleData
  day: string
  initialPatient?: string
  initialDoctor?: string
  initialStart?: string
  walkin?: boolean
  appointment?: Appointment
  request?: FollowupRequest
  sourceConsultationId?: string
  disabled: boolean
  command: Command
  onClose: () => void
}) {
  const [patient, setPatient] = useState(initialPatient ?? "")
  const [doctor, setDoctor] = useState(
    appointment?.doctor_id ??
      initialDoctor ??
      request?.requester_id ??
      data.doctors.find((d) => d.active)?.id ??
      "",
  )
  const [date, setDate] = useState(appointment?.service_day ?? day)
  const [minutes, setMinutes] = useState(
    appointment?.starts_at
      ? (Date.parse(appointment.ends_at!) - Date.parse(appointment.starts_at)) / 60000
      : (data.doctors.find((d) => d.id === doctor)?.minutes ?? 30),
  )
  const slotKey = `${doctor}:${date}:${minutes}:${appointment?.id ?? ""}`
  const [slotResult, setSlotResult] = useState<{
    key: string
    rows: { start: string; label: string }[]
  }>({ key: "", rows: [] })
  const slots = slotResult.key === slotKey ? slotResult.rows : []
  const [selection, setSelection] = useState({
    key: slotKey,
    value: initialStart ?? appointment?.starts_at ?? "",
  })
  const chosen = selection.key === slotKey ? selection.value : ""
  const start = slots.find((s) => Date.parse(s.start) === Date.parse(chosen))?.start ?? ""
  const setStart = (value: string) => setSelection({ key: slotKey, value })
  const [slotFailure, setSlotFailure] = useState({ key: "", message: "" })
  const slotError = slotFailure.key === slotKey ? slotFailure.message : ""
  const [overbook, setOverbook] = useState(appointment?.overbook ?? false)
  const [creating, setCreating] = useState(false)
  const [reason, setReason] = useState("")
  const [time, setTime] = useState(
    initialStart || appointment?.starts_at
      ? localTime(initialStart ?? appointment!.starts_at!, data.hospital.zone)
      : "09:00",
  )
  const [room, setRoom] = useState(appointment?.room ?? "")
  useEffect(() => {
    if (!doctor || !date) return
    const c = new AbortController()
    fetch(
      `/api/scheduling?mode=slots&doctor=${doctor}&day=${date}&minutes=${minutes}${appointment ? `&exclude=${appointment.id}` : ""}`,
      {
        signal: c.signal,
      },
    )
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw Error(d.error)
        setSlotResult({ key: slotKey, rows: d.slots })
        setSlotFailure({ key: slotKey, message: "" })
      })
      .catch(() => {
        if (!c.signal.aborted)
          setSlotFailure({ key: slotKey, message: "No se pudo comprobar la disponibilidad" })
      })
    return () => c.abort()
  }, [doctor, date, minutes, appointment, slotKey, data])
  return (
    <>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void command(walkin ? "walk_in" : "appointment", {
            id: appointment?.id ?? crypto.randomUUID(),
            version: appointment?.version ?? 0,
            doctorId: doctor,
            patientId: patient,
            ...(!walkin
              ? {
                  ...(overbook ? { localStart: `${date}T${time}` } : { start }),
                  minutes,
                  room,
                  overbook,
                  reason,
                  ...(sourceConsultationId && !request && !appointment
                    ? { sourceConsultationId }
                    : {}),
                  ...(request ? { requestId: request.id, requestVersion: request.version } : {}),
                }
              : {}),
          })
        }}
      >
        <h2 className="text-lg font-semibold">
          {appointment
            ? "Reprogramar turno"
            : request
              ? "Resolver solicitud de control"
              : "Nuevo turno o llegada"}
        </h2>
        {request && (
          <p>
            Solicitado por {request.requester_name} · Plazo: {request.due_date}. Si cambiás el
            médico, indicá el motivo.
          </p>
        )}
        <fieldset disabled={disabled} className="space-y-3">
          <PatientPicker
            value={patient}
            onChange={setPatient}
            disabled={disabled || !!appointment || !!request || !!sourceConsultationId}
          />
          {!patient && !appointment && !request && !sourceConsultationId && (
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => setCreating(true)}
            >
              Agregar paciente
            </Button>
          )}
          <label className="block">
            Médico
            <select
              className={inputClass}
              required
              value={doctor}
              onChange={(e) => {
                setDoctor(e.target.value)
                setMinutes(data.doctors.find((d) => d.id === e.target.value)?.minutes ?? 30)
              }}
            >
              {data.doctors
                .filter((d) => d.active)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </select>
          </label>
          {!walkin && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label>
                  Fecha
                  <Input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                  {date && (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {dateLabel(date)}
                    </span>
                  )}
                </label>
                <label>
                  Duración (minutos)
                  <Input
                    type="number"
                    min={5}
                    max={480}
                    required
                    value={minutes}
                    onChange={(e) => setMinutes(Number(e.target.value))}
                  />
                </label>
              </div>
              {data.role === "doctor" && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={overbook}
                    onChange={(e) => setOverbook(e.target.checked)}
                  />
                  Autorizar sobreturno / fuera de horario
                </label>
              )}
              {overbook ? (
                <label className="block">
                  Hora del hospital
                  <Input
                    type="time"
                    required
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  />
                </label>
              ) : (
                <label className="block">
                  Horario disponible
                  <select
                    className={inputClass}
                    value={start}
                    required
                    onChange={(e) => setStart(e.target.value)}
                  >
                    <option value="">Elegir horario</option>
                    {slots.map((s) => (
                      <option key={s.start} value={s.start}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  {slotError ||
                    (slotResult.key !== slotKey
                      ? "Comprobando horarios…"
                      : !slots.length
                        ? "Sin horarios disponibles para esta duración. Elegí otra fecha."
                        : chosen && !start
                          ? "El horario elegido no está disponible. Seleccioná una alternativa."
                          : "")}
                  {start && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Finaliza a las{" "}
                      {localTime(
                        new Date(Date.parse(start) + minutes * 60000).toISOString(),
                        data.hospital.zone,
                      )}
                    </p>
                  )}
                </label>
              )}
              <details className="rounded-lg border p-3 text-sm">
                <summary className="cursor-pointer text-muted-foreground">
                  Consultorio (opcional)
                </summary>
                <div className="mt-3">
                  {" "}
                  <label>
                    Consultorio (opcional)
                    <Input value={room} maxLength={120} onChange={(e) => setRoom(e.target.value)} />
                  </label>
                </div>
              </details>
              {(overbook || !!appointment || (!!request && request.requester_id !== doctor)) && (
                <label className="block">
                  Motivo administrativo del cambio o excepción
                  <Input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={300}
                    required={
                      overbook || !!appointment || (!!request && request.requester_id !== doctor)
                    }
                  />
                </label>
              )}
            </>
          )}
          <div className="schedule-panel-actions flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={!patient || !doctor || (!walkin && !overbook && !start)}
            >
              {walkin ? "Registrar llegada" : "Guardar turno"}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              Cerrar
            </Button>
          </div>
        </fieldset>
      </form>
      {creating && (
        <NewPatientModal
          onClose={() => setCreating(false)}
          onComplete={(p) => {
            setPatient(p.id)
            setCreating(false)
          }}
        />
      )}
    </>
  )
}
export function RequestCard({
  request: r,
  disabled,
  command,
  onBook,
}: {
  request: FollowupRequest
  disabled: boolean
  command: Command
  onBook: () => void
}) {
  const [draft, setDraft] = useState<{ contact: string; version: number } | null>(null)
  const contact = draft?.contact ?? r.contact
  async function save(state: "in_progress" | "cancelled") {
    if (
      await command("request_status", {
        id: r.id,
        version: draft?.version ?? r.version,
        state,
        contact,
      })
    )
      setDraft(null)
  }
  return (
    <article className="space-y-3 rounded-xl border p-4">
      <h3 className="font-semibold">{r.patient_name}</h3>
      <p>
        Control solicitado por {r.requester_name} · Hasta {r.due_date} ·{" "}
        {r.state === "in_progress" ? "En gestión" : "Pendiente"}
      </p>
      {r.legacy_id && (
        <p>
          Cita anterior para revisar: {r.legacy_schedule?.date} {r.legacy_schedule?.time}. Todavía
          no ocupa un horario.
        </p>
      )}
      <label className="block text-sm">
        Contacto / coordinación administrativa
        <Input
          maxLength={300}
          value={contact}
          onChange={(e) =>
            setDraft((old) => ({ contact: e.target.value, version: old?.version ?? r.version }))
          }
          placeholder="Sin información clínica"
        />
      </label>
      {draft && draft.version !== r.version && (
        <p role="status" className="text-sm text-amber-800">
          La solicitud cambió mientras escribías. Tu nota se conserva.{" "}
          <Button variant="link" onClick={() => setDraft(null)}>
            Cargar la versión actual
          </Button>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={disabled} onClick={onBook}>
          Asignar turno
        </Button>
        <Button variant="outline" disabled={disabled} onClick={() => void save("in_progress")}>
          Guardar gestión
        </Button>
        <Button variant="outline" disabled={disabled} onClick={() => void save("cancelled")}>
          Cerrar solicitud
        </Button>
      </div>
    </article>
  )
}
export function Availability({
  data,
  day,
  disabled,
  command,
}: {
  data: ScheduleData
  day: string
  disabled: boolean
  command: Command
}) {
  const [doctor, setDoctor] = useState(data.doctors.find((d) => d.active)?.id ?? "")
  const [kind, setKind] = useState("rule")
  const formRef = useRef<HTMLFormElement>(null)
  const [preview, setPreview] = useState<{
    kind: string
    body: Record<string, unknown>
    affected: { id: string; patient: string; day: string }[]
  } | null>(null)
  const [previewError, setPreviewError] = useState("")
  const [previewBusy, setPreviewBusy] = useState(false)
  async function propose(kind: string, body: Record<string, unknown>) {
    setPreviewBusy(true)
    setPreviewError("")
    try {
      const r = await fetch("/api/scheduling?preview=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: crypto.randomUUID(), kind, data: body }),
        signal: AbortSignal.timeout(15000),
      })
      const result = await r.json()
      if (!r.ok) throw Error(result.error)
      setPreview({ kind, body, affected: result.affected })
    } catch (e) {
      setPreviewError(e instanceof Error ? e.message : "No se pudo comprobar el cambio")
    } finally {
      setPreviewBusy(false)
    }
  }
  return (
    <section className="space-y-4">
      <p>Los cambios conservan los turnos existentes. Los afectados se señalan para reprogramar.</p>
      <label className="block">
        Médico
        <select className={inputClass} value={doctor} onChange={(e) => setDoctor(e.target.value)}>
          {data.doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <form
        key={doctor}
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void command("duration", {
            id: crypto.randomUUID(),
            doctorId: doctor,
            minutes: Number(f.get("minutes")),
          })
        }}
      >
        <label>
          Duración habitual
          <Input
            name="minutes"
            type="number"
            min={5}
            max={480}
            defaultValue={data.doctors.find((d) => d.id === doctor)?.minutes ?? 30}
            required
          />
        </label>
        <Button disabled={disabled}>Guardar duración</Button>
      </form>
      <div className="space-y-2">
        {data.rules
          .filter((r) => r.doctor_id === doctor)
          .map((r) => (
            <div
              className="flex flex-wrap justify-between gap-2 rounded border bg-white p-3"
              key={r.id}
            >
              <p>
                {weekdays[r.weekday]} {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)} · Desde{" "}
                {r.valid_from}
                {r.valid_until ? ` hasta ${r.valid_until}` : ""}
              </p>
              <Button
                variant="outline"
                disabled={disabled}
                onClick={() => {
                  void propose("remove_rule", { id: r.id, version: r.version, doctorId: doctor })
                }}
              >
                Quitar franja
              </Button>
            </div>
          ))}
      </div>
      <div className="space-y-2">
        {data.exceptions
          .filter((r) => r.doctor_id === doctor)
          .map((r) => (
            <div
              className="flex flex-wrap justify-between gap-2 rounded border bg-white p-3"
              key={r.id}
            >
              <p>
                {r.day} {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)} ·{" "}
                {r.kind === "blocked" ? "Bloqueo" : "Apertura"} · {r.reason}
              </p>
              <Button
                variant="outline"
                disabled={disabled}
                onClick={() =>
                  void propose("remove_exception", {
                    id: r.id,
                    version: r.version,
                    doctorId: doctor,
                  })
                }
              >
                Quitar excepción
              </Button>
            </div>
          ))}
      </div>
      <form
        ref={formRef}
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const common = {
            id: crypto.randomUUID(),
            version: 0,
            doctorId: doctor,
            from: f.get("from"),
            until: f.get("until"),
          }
          void propose(
            kind,
            kind === "rule"
              ? {
                  ...common,
                  weekday: Number(f.get("weekday")),
                  validFrom: f.get("validFrom"),
                  ...(f.get("validUntil") ? { validUntil: f.get("validUntil") } : {}),
                }
              : { ...common, day: f.get("day"), type: f.get("type"), reason: f.get("reason") },
          )
        }}
      >
        <fieldset className="grid gap-3 sm:grid-cols-2" disabled={disabled || previewBusy}>
          <label>
            Agregar
            <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="rule">Franja semanal</option>
              <option value="exception">Excepción por fecha</option>
            </select>
          </label>
          {kind === "rule" ? (
            <>
              <label>
                Día de la semana
                <select name="weekday" className={inputClass}>
                  {weekdays.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Vigente desde
                <Input name="validFrom" type="date" defaultValue={day} required />
              </label>
              <label>
                Vigente hasta (opcional)
                <Input name="validUntil" type="date" />
              </label>
            </>
          ) : (
            <>
              <label>
                Fecha
                <Input name="day" type="date" defaultValue={day} required />
              </label>
              <label>
                Tipo
                <select className={inputClass} name="type">
                  <option value="blocked">Bloquear por ausencia</option>
                  <option value="open">Abrir disponibilidad</option>
                </select>
              </label>
              <label>
                Motivo
                <Input name="reason" maxLength={300} required />
              </label>
            </>
          )}
          <label>
            Desde
            <Input name="from" type="time" defaultValue="09:00" required />
          </label>
          <label>
            Hasta
            <Input name="until" type="time" defaultValue="13:00" required />
          </label>
          <Button type="submit">Guardar disponibilidad</Button>
        </fieldset>
      </form>
      {previewError && <p role="alert">{previewError}</p>}
      {preview && (
        <div
          role="region"
          aria-label="Revisión de disponibilidad"
          className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4"
        >
          <h3 className="font-semibold">Revisar cambio antes de guardar</h3>
          <p>
            {preview.affected.length} turno(s) quedarían pendientes de reprogramación. Los pacientes
            conservan sus reservas hasta que se resuelvan.
          </p>
          <ul>
            {preview.affected.map((a) => (
              <li key={a.id}>
                {a.day} · {a.patient}
              </li>
            ))}
          </ul>
          <Button
            disabled={disabled || previewBusy}
            onClick={() => {
              void command(preview.kind, preview.body).then((ok) => {
                if (ok) setPreview(null)
              })
            }}
          >
            Confirmar cambio de disponibilidad
          </Button>
          <Button variant="outline" onClick={() => setPreview(null)}>
            Descartar cambio
          </Button>
        </div>
      )}
    </section>
  )
}
