"use client"
import { useEffect, useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useWorkProtection } from "./work-protection"
type Episode = {
  id: string
  procedure: string
  procedure_date: string | null
  status: string
  version: number
  linked: boolean
}
type Closure = {
  id: string
  version: number
  indications: string
  alarms: string
  follow_up: string
  documents: string[]
}
type Appointment = {
  id: string
  version: number
  date: string
  time: string | null
  zone: string
  status: string
}
type Task = { id: string; version: number; due_date: string; text: string; status: string }
type Caregiver = {
  id: string
  name: string
  relationship: string
  email: string
  scope: string[]
  revoked_at: string | null
}
type State = {
  patientId: string | null
  patientEmail: string | null
  episodes: Episode[]
  closures: Closure[]
  appointments: Appointment[]
  caregivers: Caregiver[]
  tasks: Task[]
}
const docs = ["indicaciones", "alarmas", "seguimiento"]
export function ClinicalOperations({
  id,
  validated,
  onPendingChange,
}: {
  id: string
  validated: boolean
  onPendingChange?: (pending: boolean) => void
}) {
  const [state, setState] = useState<State | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [dirty, setDirty] = useState(false),
    [preview, setPreview] = useState<Record<string, string> | null>(null)
  const pending = useRef<{ kind: string; data: Record<string, unknown> } | null>(null)
  useWorkProtection(dirty || busy || uncertain)
  useEffect(() => {
    onPendingChange?.(dirty || busy || uncertain)
  }, [dirty, busy, uncertain, onPendingChange])
  async function reload() {
    const r = await fetch(`/api/consultations/${id}/operations`, { cache: "no-store" })
    const d = await r.json()
    if (!r.ok) throw Error(d.error)
    setState(d)
  }
  useEffect(() => {
    void Promise.resolve()
      .then(reload)
      .catch((e) => setError(e.message))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  async function command(kind: string, data: Record<string, unknown>, retry = false) {
    if (uncertain && !retry) return
    setBusy(true)
    setError("")
    const body = retry ? pending.current! : { kind, data: { ...data, operationId: crypto.randomUUID() } }
    pending.current = body
    try {
      const r = await fetch(`/api/consultations/${id}/operations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const d = await r.json()
      if (!r.ok) {
        if (r.status >= 500) setUncertain(true)
        else {
          setUncertain(false)
          pending.current = null
        }
        throw Error(d.error)
      }
      setUncertain(false)
      pending.current = null
      setDirty(false)
      await reload()
    } catch (e) {
      if (pending.current) setUncertain(true)
      setError(e instanceof Error ? e.message : "No se pudo comprobar la operación")
    } finally {
      setBusy(false)
    }
  }
  function form(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    return new FormData(e.currentTarget)
  }
  const str = (f: FormData, k: string) => String(f.get(k) ?? "")
  if (!state) return <p role="status">{error || "Cargando cierre y episodios…"}</p>
  return (
    <section className="space-y-4 rounded-xl border p-4" onChange={() => setDirty(true)}>
      <h2 className="text-lg font-semibold">Continuidad y cierre</h2>
      {error && <p role="alert">{error}</p>}
      {uncertain && (
        <div role="alert">
          <p>No se pudo confirmar el resultado. Repetir comprueba la misma operación sin duplicarla.</p>
          <Button onClick={() => command("", {}, true)} disabled={busy}>
            Comprobar operación pendiente
          </Button>
        </div>
      )}
      <fieldset disabled={busy || uncertain} className="space-y-4">
        <details>
          <summary className="min-h-11 font-medium">Episodios y procedimientos</summary>
          {state.patientId ? (
            <>
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  const f = form(e)
                  void command("episode", {
                    action: "create",
                    procedure: str(f, "procedure"),
                    date: str(f, "date") || null,
                  })
                }}
              >
                <label>
                  Procedimiento
                  <Input name="procedure" required maxLength={20000} />
                </label>
                <label>
                  Fecha opcional
                  <Input name="date" type="date" />
                </label>
                <Button>Crear episodio</Button>
              </form>
              {state.episodes.map((x) => (
                <div key={x.id} className="space-y-2 border-t py-3">
                  <p>
                    {x.procedure} · {x.procedure_date ?? "Fecha no informada"} · {x.status}
                  </p>
                  <Button
                    variant="outline"
                    onClick={() => command("episode", { action: "link", episodeId: x.id, linked: !x.linked })}
                  >
                    {x.linked ? "Desvincular de esta consulta" : "Vincular a esta consulta"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      command("episode", {
                        action: "status",
                        episodeId: x.id,
                        version: x.version,
                        status: x.status === "abierto" ? "cerrado" : "abierto",
                      })
                    }
                  >
                    {x.status === "abierto" ? "Cerrar episodio" : "Reabrir episodio"}
                  </Button>
                </div>
              ))}
            </>
          ) : (
            <p>Los episodios requieren una ficha de paciente asociada.</p>
          )}
        </details>
        {validated && (
          <>
            <details open>
              <summary className="min-h-11 font-medium">Indicaciones y documento para paciente</summary>
              <p>
                Cada confirmación crea una versión independiente del cierre. La firma clínica permanece
                conservada.
              </p>
              <form
                key={state.closures[0]?.id ?? "new"}
                className="space-y-3"
                onSubmit={(e) => {
                  const f = form(e)
                  void command("closure", {
                    expectedVersion: state.closures[0]?.version ?? 0,
                    indications: str(f, "indications"),
                    alarms: str(f, "alarms"),
                    followUp: str(f, "followUp"),
                    documents: f.getAll("documents"),
                  })
                }}
              >
                <label>
                  Indicaciones médicas
                  <Textarea
                    name="indications"
                    required
                    maxLength={20000}
                    defaultValue={state.closures[0]?.indications}
                  />
                </label>
                <label>
                  Pautas de alarma
                  <Textarea
                    name="alarms"
                    required
                    maxLength={20000}
                    defaultValue={state.closures[0]?.alarms}
                  />
                </label>
                <label>
                  Seguimiento
                  <Textarea
                    name="followUp"
                    required
                    maxLength={20000}
                    defaultValue={state.closures[0]?.follow_up}
                  />
                </label>
                <p>Seleccioná qué incluir en el documento para paciente/cuidador:</p>
                {docs.map((d) => (
                  <label key={d} className="block">
                    <input
                      type="checkbox"
                      name="documents"
                      value={d}
                      defaultChecked={state.closures[0]?.documents.includes(d) ?? false}
                    />{" "}
                    {d}
                  </label>
                ))}
                <Button
                  variant="outline"
                  type="button"
                  onClick={(e) => {
                    const f = new FormData(e.currentTarget.form!)
                    setPreview(
                      Object.fromEntries(
                        f
                          .getAll("documents")
                          .map((d) => [
                            String(d),
                            str(
                              f,
                              d === "indicaciones" ? "indications" : d === "alarmas" ? "alarms" : "followUp",
                            ),
                          ]),
                      ),
                    )
                  }}
                >
                  Vista previa para paciente
                </Button>
                <Button>Confirmar nueva versión del cierre</Button>
              </form>
              {preview && (
                <article className="whitespace-pre-wrap rounded border p-3">
                  <h3>Vista previa del documento seleccionado</h3>
                  {Object.entries(preview).map(([k, v]) => (
                    <section key={k}>
                      <h4 className="font-semibold">{k}</h4>
                      <p>{v}</p>
                    </section>
                  ))}
                </article>
              )}
              {state.closures.map((x) => (
                <p key={x.id}>
                  Cierre versión {x.version} ·{" "}
                  <a
                    className="underline"
                    href={`/api/consultations/${id}/closure-document?version=${x.version}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Vista previa y descarga del documento PDF
                  </a>
                </p>
              ))}
              <p>
                <a
                  className="underline"
                  href={`/api/consultations/${id}/final-report`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Informe clínico completo para profesional
                </a>
              </p>
            </details>
            <details>
              <summary className="min-h-11 font-medium">Citas registradas</summary>
              <p>Sin hora se registra una propuesta de control, sin instante reservado.</p>
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  const f = form(e)
                  void command("appointment", {
                    id: crypto.randomUUID(),
                    version: 0,
                    date: str(f, "date"),
                    time: str(f, "time") || null,
                    zone: str(f, "zone"),
                    status: str(f, "status"),
                  })
                }}
              >
                <label>
                  Fecha
                  <Input type="date" name="date" required />
                </label>
                <label>
                  Hora opcional
                  <Input type="time" name="time" />
                </label>
                <label>
                  Zona horaria
                  <Input name="zone" defaultValue="America/Argentina/Tucuman" required />
                </label>
                <label>
                  Estado
                  <select name="status" className="block w-full border p-2">
                    <option value="propuesta">Propuesta</option>
                    <option value="confirmada_por_medico">Confirmada por médico</option>
                  </select>
                </label>
                <Button>Registrar cita</Button>
              </form>
              {state.appointments.map((x) => (
                <div key={x.id} className="border-t py-2">
                  <p>
                    {x.date} {x.time ?? "Sin hora"} · {x.zone} · {x.status}
                  </p>
                  {x.status === "propuesta" && x.time && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        command("appointment", {
                          id: x.id,
                          version: x.version,
                          date: x.date,
                          time: x.time?.slice(0, 5) ?? null,
                          zone: x.zone,
                          status: "confirmada_por_medico",
                        })
                      }
                    >
                      Confirmar cita por médico
                    </Button>
                  )}
                  {x.status !== "cancelada" && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        command("appointment", {
                          id: x.id,
                          version: x.version,
                          date: x.date,
                          time: x.time?.slice(0, 5) ?? null,
                          zone: x.zone,
                          status: "cancelada",
                        })
                      }
                    >
                      Cancelar cita
                    </Button>
                  )}
                </div>
              ))}
            </details>
            <details>
              <summary className="min-h-11 font-medium">Tareas de seguimiento</summary>
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  const f = form(e)
                  void command("task", {
                    id: crypto.randomUUID(),
                    version: 0,
                    dueDate: str(f, "date"),
                    text: str(f, "text"),
                    status: "pendiente",
                  })
                }}
              >
                <label>
                  Tarea
                  <Textarea name="text" required maxLength={2000} />
                </label>
                <label>
                  Vencimiento
                  <Input name="date" type="date" required />
                </label>
                <Button>Registrar tarea</Button>
              </form>
              {state.tasks.map((x) => (
                <div key={x.id}>
                  <p>
                    {x.due_date} · {x.text} · {x.status}
                  </p>
                  {x.status === "pendiente" && (
                    <>
                      <Button
                        variant="outline"
                        onClick={() =>
                          command("task", {
                            id: x.id,
                            version: x.version,
                            dueDate: x.due_date,
                            text: x.text,
                            status: "completada",
                          })
                        }
                      >
                        Completar
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() =>
                          command("task", {
                            id: x.id,
                            version: x.version,
                            dueDate: x.due_date,
                            text: x.text,
                            status: "cancelada",
                          })
                        }
                      >
                        Cancelar
                      </Button>
                    </>
                  )}
                </div>
              ))}
            </details>
            <details>
              <summary className="min-h-11 font-medium">Cuidador y autorización</summary>
              {state.patientId ? (
                <>
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      const f = form(e)
                      void command("caregiver", {
                        action: "authorize",
                        id: crypto.randomUUID(),
                        name: str(f, "name"),
                        relationship: str(f, "relationship"),
                        email: str(f, "email"),
                        authorization: str(f, "authorization"),
                        scope: f.getAll("scope"),
                      })
                    }}
                  >
                    <label>
                      Identidad del cuidador
                      <Input name="name" required maxLength={300} />
                    </label>
                    <label>
                      Relación
                      <Input name="relationship" required maxLength={300} />
                    </label>
                    <label>
                      Contacto verificado
                      <Input name="email" type="email" required maxLength={320} />
                    </label>
                    <label>
                      Autorización registrada
                      <Textarea name="authorization" required maxLength={2000} />
                    </label>
                    <p>Alcance autorizado:</p>
                    {docs.map((d) => (
                      <label className="block" key={d}>
                        <input type="checkbox" name="scope" value={d} /> {d}
                      </label>
                    ))}
                    <Button>Registrar autorización</Button>
                  </form>
                  {state.caregivers.map((x) => (
                    <div key={x.id} className="border-t py-2">
                      <p>
                        {x.name} · {x.relationship} · {x.email} · {x.scope.join(", ")} ·{" "}
                        {x.revoked_at ? "Revocada" : "Vigente"}
                      </p>
                      {!x.revoked_at && (
                        <Button
                          variant="outline"
                          onClick={() => command("caregiver", { action: "revoke", id: x.id })}
                        >
                          Revocar autorización
                        </Button>
                      )}
                    </div>
                  ))}
                </>
              ) : (
                <p>Requiere una ficha asociada.</p>
              )}
            </details>
            <section>
              <h3 className="font-semibold">Comunicaciones</h3>
              <p>
                Correo no configurado. Podés cerrar, descargar documentos y registrar citas. No se encolan
                mensajes.
              </p>
              <p>Contacto de la ficha: {state.patientEmail ?? "No informado"}</p>
            </section>
          </>
        )}
      </fieldset>
    </section>
  )
}
