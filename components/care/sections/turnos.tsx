"use client"
import { useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { CalendarDays, Check, CheckCircle2, ClipboardList, FlaskConical, History, Mail, MessageCircle, Pencil, Phone, Pill, Plus, Send, Stethoscope, Trash2 } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { CircleItem } from "@/lib/care/quick-items"
import { validDate, type CareInstruction } from "@/lib/care/instructions"
import { instructionTitle } from "../instruction-summary"
import { indicacionesDe, mismoMedico, opcionesMedicos } from "@/lib/care/professional-match"
import { useInstructions } from "../proto/use-instructions"
import { useToast } from "../proto/shell"
import { firstName } from "../proto/people"
import { useCircleItems, ESPECIALIDADES, ESTUDIOS, FREC, INDICACIONES, proxFecha, type CircleItemsState } from "../proto/items"
import { useOwnTurnos, usePersonalProfile } from "../proto/profile"
import { Card, CardTitle, DateParts, Empty, ErrorBox, ModeToggle, Note, PageHead, ScreenBody, Tag, btnSm } from "./ui"
import { circleBase, hubBack, untilLabel } from "./hub"

// Turnos y médicos, y trámites y estudios (mockup 17), sobre los ítems compartidos del círculo.
// Los turnos propios («Yo») viven en el perfil personal, con la misma forma.

const str = (v: unknown) => (typeof v === "string" ? v : "")
const todayKey = () => new Date().toLocaleDateString("en-CA")
const longDay = (v: string) => (v ? new Date(v + "T12:00:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "Sin fecha")
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function FormError({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
      {text}
    </p>
  ) : null
}
function Actions({ busy, onCancel, label = "Guardar" }: { busy: boolean; onCancel: () => void; label?: string }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row">
      <button type="button" className="cuidado-btn-outline" disabled={busy} onClick={onCancel}>
        Cancelar
      </button>
      <button type="submit" className="cuidado-btn flex-1" disabled={busy}>
        {busy ? "Guardando…" : label}
      </button>
    </div>
  )
}

function Especialidad({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const [other, setOther] = useState(Boolean(value && !ESPECIALIDADES.includes(value)))
  return (
    <div>
      <label className="cuidado-label" htmlFor={`${id}-sel`}>
        Especialidad
      </label>
      <select className="cuidado-field" id={`${id}-sel`} value={other ? "__otra__" : value} onChange={(e) => (e.target.value === "__otra__" ? (setOther(true), onChange("")) : (setOther(false), onChange(e.target.value)))}>
        <option value="">Sin especialidad</option>
        {ESPECIALIDADES.map((e) => (
          <option key={e}>{e}</option>
        ))}
        <option value="__otra__">Otra (escribir)</option>
      </select>
      {other && (
        <div className="mt-3">
          <label className="cuidado-label" htmlFor={id}>
            Otra especialidad
          </label>
          <input className="cuidado-field" id={id} maxLength={120} value={value} onChange={(e) => onChange(e.target.value)} />
        </div>
      )}
    </div>
  )
}

/* ── Turnos ── */
function TurnoForm({ state, medicos, item, yo, onDone }: { state: CircleItemsState; medicos: string[]; item?: CircleItem; yo: boolean; onDone: () => void }) {
  const toast = useToast()
  const [medico, setMedico] = useState(str(item?.data.medico))
  const [writing, setWriting] = useState(!medicos.length || Boolean(item && !medicos.includes(str(item.data.medico))))
  const [esp, setEsp] = useState(str(item?.data.especialidad))
  const [fecha, setFecha] = useState(str(item?.data.fecha))
  const [hora, setHora] = useState(str(item?.data.hora))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function save() {
    if (!medico.trim()) return setError("Elegí o escribí el médico o la médica.")
    if (fecha && !validDate(fecha)) return setError("Revisá el día, el mes y el año del turno.")
    setBusy(true)
    try {
      await state.write(item ?? null, { ...(item?.data ?? {}), medico: medico.trim(), especialidad: esp, fecha: fecha || null, hora: hora || null })
      toast("Turno guardado")
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card label="turno-form">
      <form
        id={yo ? "form-turno-propio" : "form-turno-familiar"}
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <CardTitle id="turno-form" icon={CalendarDays}>
          {yo ? "Nuevo turno propio" : "Nuevo turno"}
        </CardTitle>
        {!yo && <ModeToggle />}
        {medicos.length > 0 && (
          <div>
            <label className="cuidado-label" htmlFor="tf-medico-sel">
              Médico o médica
            </label>
            <select className="cuidado-field" id="tf-medico-sel" value={writing ? "__otro__" : medico} onChange={(e) => (e.target.value === "__otro__" ? (setWriting(true), setMedico("")) : (setWriting(false), setMedico(e.target.value)))}>
              <option value="">Elegí…</option>
              {medicos.map((m) => (
                <option key={m}>{m}</option>
              ))}
              <option value="__otro__">Otro (escribir)</option>
            </select>
          </div>
        )}
        {writing && (
          <div>
            <label className="cuidado-label" htmlFor="tf-medico">
              {medicos.length ? "Nombre del médico o la médica" : "Médico o médica"}
            </label>
            <input className="cuidado-field" id="tf-medico" maxLength={200} value={medico} onChange={(e) => setMedico(e.target.value)} />
          </div>
        )}
        <Especialidad id="tf-esp" value={esp} onChange={setEsp} />
        <DateParts id="tf-fecha" legend="Fecha del turno" value={fecha} onChange={setFecha} />
        <div>
          <label className="cuidado-label" htmlFor="tf-hora">
            Hora (opcional)
          </label>
          <input className="cuidado-field num" style={{ maxWidth: "10rem" }} id="tf-hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
        </div>
        <FormError text={error} />
        <Actions busy={busy} onCancel={onDone} label="Guardar turno" />
      </form>
    </Card>
  )
}

function PastTurno({ t, state }: { t: CircleItem; state: CircleItemsState }) {
  const toast = useToast()
  const [step, setStep] = useState<"ask" | "detail" | null>(null)
  const [ind, setInd] = useState("")
  const [busy, setBusy] = useState(false)
  const d = t.data
  async function save(realizado: boolean, indicaciones?: string) {
    setBusy(true)
    try {
      await state.write(t, { ...t.data, realizado, ...(indicaciones !== undefined ? { indicaciones } : {}) })
      toast(realizado ? "Turno marcado como realizado" : "Turno marcado como no realizado")
      setStep(null)
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }
  if (d.realizado === true || d.realizado === false)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone={d.realizado ? "green" : "neutral"} icon={d.realizado ? Check : undefined}>
          {d.realizado ? "Se realizó" : "No se realizó"}
        </Tag>
        {d.indicaciones ? <p className="care-literal w-full text-[0.9375rem]">Indicó: {str(d.indicaciones)}</p> : null}
      </div>
    )
  if (step === "detail")
    return (
      <div className="space-y-3">
        <div>
          <label className="cuidado-label" htmlFor={`ind-${t.id}`}>
            ¿Qué indicó el médico? (opcional)
          </label>
          <textarea className="cuidado-field" id={`ind-${t.id}`} rows={2} maxLength={2000} value={ind} onChange={(e) => setInd(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy} onClick={() => void save(true, ind.trim())}>
            Guardar
          </button>
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setStep(null)}>
            Cancelar
          </button>
        </div>
      </div>
    )
  return (
    <fieldset>
      <legend className="text-[0.9375rem]">¿Se realizó?</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setStep("detail")}>
          <Check className="h-5 w-5" aria-hidden="true" />
          Sí, se realizó
        </button>
        <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => void save(false)}>
          No se realizó
        </button>
      </div>
    </fieldset>
  )
}

function TurnosCards({ state, patient, yo }: { state: CircleItemsState; patient: CarePatientSummary | null; yo: boolean }) {
  const hoy = todayKey()
  const all = [...(state.items ?? [])]
  const prox = all.filter((t) => str(t.data.fecha) >= hoy && str(t.data.fecha)).sort((a, b) => `${str(a.data.fecha)}${str(a.data.hora)}`.localeCompare(`${str(b.data.fecha)}${str(b.data.hora)}`))
  const past = all.filter((t) => !str(t.data.fecha) || str(t.data.fecha) < hoy).sort((a, b) => str(b.data.fecha).localeCompare(str(a.data.fecha)))
  const when = (t: CircleItem) => `${capital(longDay(str(t.data.fecha)))}${t.data.hora ? ` · ${str(t.data.hora)}` : ""}`
  const name = (t: CircleItem) => `${str(t.data.medico) || "Turno médico"}${t.data.especialidad ? ` · ${str(t.data.especialidad)}` : ""}`
  return (
    <>
      <Card label="t-prox">
        <CardTitle id="t-prox" icon={CalendarDays}>
          Próximos
        </CardTitle>
        {state.error && (
          <div className="mt-3">
            <ErrorBox onRetry={() => void state.reload()}>{state.error}</ErrorBox>
          </div>
        )}
        {state.items && prox.length === 0 && <p className="mt-2 text-care-muted">No hay turnos próximos cargados.</p>}
        <ul className="mt-1 divide-y divide-care-line">
          {prox.map((t) => (
            <li key={t.id} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{name(t)}</p>
                <p className="num text-care-muted">{when(t)}</p>
                {t.data.direccion ? <p className="text-[0.875rem] text-care-muted">{str(t.data.direccion)}</p> : null}
              </div>
              <Tag tone="amber">{untilLabel(str(t.data.fecha))}</Tag>
            </li>
          ))}
        </ul>
      </Card>
      {past.length > 0 && (
        <Card label="t-past">
          <CardTitle id="t-past" icon={History}>
            Pasados
          </CardTitle>
          <ul className="mt-1 divide-y divide-care-line">
            {past.map((t) => (
              <li key={t.id} className="space-y-3 py-3">
                <div>
                  <p className="font-medium">{name(t)}</p>
                  <p className="num text-care-muted">{when(t)}</p>
                </div>
                <PastTurno t={t} state={state} />
                {!yo && patient && t.data.realizado !== false && (
                  <Link href={`${circleBase(patient)}/indicaciones?nuevo=1`} className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
                    <Plus className="h-5 w-5" aria-hidden="true" />
                    Cargar las indicaciones de este turno
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}

/* ── Médicos ── */
function MedicoForm({ state, item, onDone }: { state: CircleItemsState; item?: CircleItem; onDone: () => void }) {
  const toast = useToast()
  const [v, setV] = useState({ nombre: str(item?.data.nombre), especialidad: str(item?.data.especialidad), telefono: str(item?.data.telefono), mail: str(item?.data.mail), direccion: str(item?.data.direccion) })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }))
  async function save() {
    if (!v.nombre.trim()) return setError("Escribí el nombre del médico o la médica.")
    setBusy(true)
    try {
      await state.write(item ?? null, v)
      toast("Médico guardado")
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const fid = item ? `fm-${item.id.slice(0, 8)}` : "fm"
  return (
    <form
      id="form-medico"
      className="space-y-4 rounded-2xl bg-care-bg2 p-4"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <p className="font-medium">{item ? `Editar a ${str(item.data.nombre)}` : "Nuevo médico"}</p>
      <ModeToggle />
      {(
        [
          ["nombre", "Nombre", "text", 200],
          ["telefono", "Teléfono o WhatsApp (opcional)", "tel", 60],
          ["mail", "Mail (opcional)", "email", 320],
          ["direccion", "Dirección o consultorio (opcional)", "text", 300],
        ] as const
      ).map(([k, label, type, max]) => (
        <div key={k}>
          <label className="cuidado-label" htmlFor={`${fid}-${k}`}>
            {label}
          </label>
          <input className="cuidado-field" id={`${fid}-${k}`} type={type} maxLength={max} value={v[k]} onChange={set(k)} />
        </div>
      ))}
      <Especialidad id={`${fid}-esp`} value={v.especialidad} onChange={(x) => setV((y) => ({ ...y, especialidad: x }))} />
      <FormError text={error} />
      <Actions busy={busy} onCancel={onDone} label="Guardar médico" />
    </form>
  )
}

// CU-10: cada médico muestra lo que indicó (medicación e indicaciones que lo nombran) y los nombrados
// en una indicación que todavía no están en la lista se pueden sumar con un toque.
const indicacionTitulo = (r: CareInstruction) => (r.current.content.kind === "general" ? (r.current.content.receivedText ?? instructionTitle(r.current.content)) : instructionTitle(r.current.content))
function Medicos({ state, who, records, circleId }: { state: CircleItemsState; who: string; records: CareInstruction[] | null; circleId: string | null }) {
  const toast = useToast()
  const nombres = (state.items ?? []).map((m) => str(m.data.nombre))
  const activos = (records ?? []).filter((r) => r.current.state !== "archived")
  const sueltos = state.items && records ? opcionesMedicos([], activos.map((r) => r.current.content.professional)).filter((p) => !nombres.some((n) => mismoMedico(n, p))) : []
  const [form, setForm] = useState(false)
  const [edit, setEdit] = useState<string | null>(null)
  const [remove, setRemove] = useState<string | null>(null)
  return (
    <Card label="t-med">
      <CardTitle
        id="t-med"
        icon={Stethoscope}
        extra={
          !form && (
            <button type="button" className="cuidado-btn-ghost text-[0.9375rem]" onClick={() => setForm(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              Agregar médico
            </button>
          )
        }
      >
        Médicos de {who}
      </CardTitle>
      {form && (
        <div className="mt-3">
          <MedicoForm state={state} onDone={() => setForm(false)} />
        </div>
      )}
      {state.items && state.items.length === 0 && !form && <p className="mt-2 text-care-muted">Todavía no agregaste médicos.</p>}
      <ul className="mt-3 space-y-3" id="medicos-lista">
        {state.items?.map((m) => {
          const d = m.data,
            tel = str(d.telefono).replace(/\D/g, "")
          if (edit === m.id)
            return (
              <li key={m.id}>
                <MedicoForm state={state} item={m} onDone={() => setEdit(null)} />
              </li>
            )
          return (
            <li key={m.id} className="space-y-3 rounded-2xl bg-care-bg2 p-4">
              <div>
                <p className="font-medium">{str(d.nombre) || "Médico"}</p>
                <p className="text-care-muted">{[str(d.especialidad), str(d.direccion)].filter(Boolean).join(" · ") || "Sin especialidad"}</p>
              </div>
              {circleId && indicacionesDe(str(d.nombre), activos).length > 0 && (
                <div>
                  <p className="text-[0.875rem] text-care-muted">Indicó:</p>
                  <ul className="mt-1 flex flex-wrap gap-2" aria-label={`Lo que indicó ${str(d.nombre)}`}>
                    {indicacionesDe(str(d.nombre), activos).map((r) => (
                      <li key={r.id}>
                        <Link href={`/cuidado/${circleId}/${r.current.content.kind === "medication" ? "medicacion" : "indicaciones"}?ver=${r.id}`} className="cuidado-chip border border-care-line-strong bg-care-surface">
                          {r.current.content.kind === "medication" ? <Pill className="h-4 w-4" aria-hidden="true" /> : <ClipboardList className="h-4 w-4" aria-hidden="true" />}
                          {indicacionTitulo(r)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(tel || str(d.mail)) && (
                <div className="flex flex-wrap gap-2">
                  {tel && (
                    <a href={`tel:${tel}`} className={`cuidado-btn-outline ${btnSm}`}>
                      <Phone className="h-5 w-5" aria-hidden="true" />
                      Llamar · {str(d.telefono)}
                    </a>
                  )}
                  {tel && (
                    <a href={`https://wa.me/${tel}`} target="_blank" rel="noreferrer" className={`cuidado-btn-outline ${btnSm}`}>
                      <MessageCircle className="h-5 w-5" aria-hidden="true" />
                      WhatsApp
                    </a>
                  )}
                  {d.mail ? (
                    <a href={`mailto:${str(d.mail)}`} className={`cuidado-btn-outline ${btnSm}`}>
                      <Mail className="h-5 w-5" aria-hidden="true" />
                      Mail
                    </a>
                  ) : null}
                </div>
              )}
              {remove === m.id ? (
                <div role="group" aria-label={`Eliminar a ${str(d.nombre)}`} className="flex flex-wrap items-center gap-2">
                  <p className="w-full">¿Eliminar a {str(d.nombre)}?</p>
                  <button
                    type="button"
                    className={`cuidado-btn ${btnSm}`}
                    onClick={() =>
                      state
                        .write(m, null, true)
                        .then(() => toast("Médico eliminado"))
                        .catch((e) => toast((e as Error).message, "error"))
                    }
                  >
                    Sí, eliminar
                  </button>
                  <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => setRemove(null)}>
                    No
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={() => setEdit(m.id)}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Editar
                  </button>
                  <button type="button" className={`cuidado-btn-ghost ${btnSm} !text-care-danger-ink hover:!bg-care-danger-soft`} aria-label={`Eliminar a ${str(d.nombre)}`} onClick={() => setRemove(m.id)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Eliminar
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {sueltos.length > 0 && (
        <div className="mt-4 space-y-2 rounded-2xl border border-dashed border-care-line-strong p-4">
          <p className="font-medium">Nombrados en medicación o indicaciones</p>
          <p className="text-[0.9375rem] text-care-muted">Sumalos a la lista para tener sus datos a mano.</p>
          <ul className="flex flex-wrap gap-2">
            {sueltos.map((p) => (
              <li key={p}>
                <button
                  type="button"
                  className={`cuidado-btn-outline ${btnSm}`}
                  onClick={() =>
                    state
                      .write(null, { nombre: p, especialidad: "", telefono: "", mail: "", direccion: "" })
                      .then(() => toast("Médico guardado"))
                      .catch((e) => toast((e as Error).message, "error"))
                  }
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  Agregar a {p}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}

export function TurnosScreen({ patient, enabled, onDenied }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void }) {
  const params = useSearchParams()
  const [form, setForm] = useState(params.get("nuevo") === "1")
  const turnos = useCircleItems(patient, "turno", enabled)
  const medicos = useCircleItems(patient, "medico", enabled)
  const instructions = useInstructions(patient, enabled, onDenied)
  const names = (medicos.items ?? []).map((m) => str(m.data.nombre)).filter(Boolean)
  const who = firstName(patient.name)
  return (
    <ScreenBody>
      <PageHead
        title="Turnos y médicos"
        sub={patient.name}
        back={hubBack(patient)}
        actions={
          !form && (
            <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => setForm(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              Agregar turno
            </button>
          )
        }
      />
      {form && <TurnoForm state={turnos} medicos={names} yo={false} onDone={() => setForm(false)} />}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5">
          <TurnosCards state={turnos} patient={patient} yo={false} />
        </div>
        <div className="min-w-0 space-y-5">
          <div id="medicos" className="scroll-mt-28">
            <Medicos state={medicos} who={who} records={instructions.records} circleId={patient.circleId} />
          </div>
        </div>
      </div>
      <Link href={`${circleBase(patient)}/integrantes`} className="cuidado-btn-outline w-full sm:w-auto">
        <Send className="h-5 w-5" aria-hidden="true" />
        Compartir médicos y medicación con un familiar
      </Link>
    </ScreenBody>
  )
}

/** Turnos propios de la cuenta («Yo»), guardados en el perfil personal. */
export function OwnTurnosScreen({ enabled }: { enabled: boolean }) {
  const params = useSearchParams()
  const [form, setForm] = useState(params.get("nuevo") === "1")
  const profile = usePersonalProfile(enabled)
  const turnos = useOwnTurnos(profile)
  const cabecera = profile.data?.medicoCabecera?.nombre
  return (
    <ScreenBody>
      <PageHead
        title="Tus turnos"
        sub="Solo los ves vos"
        back={{ href: "/cuidado", label: "Inicio" }}
        actions={
          !form && (
            <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => setForm(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              Agregar turno
            </button>
          )
        }
      />
      {form && <TurnoForm state={turnos} medicos={cabecera ? [cabecera] : []} yo onDone={() => setForm(false)} />}
      <TurnosCards state={turnos} patient={null} yo />
      <Note>Tu médico de cabecera se carga en Bienestar.</Note>
    </ScreenBody>
  )
}

/* ── Trámites y estudios ── */
function TramiteForm({ state, onDone }: { state: CircleItemsState; onDone: () => void }) {
  const toast = useToast()
  const [v, setV] = useState({ tipo: "", subtipo: "", indicacion: "", nombre: "", fecha: "", frecuencia: "unico", destNom: "", destTel: "", destMail: "" })
  const [ind, setInd] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }))
  async function save() {
    if (!v.tipo) return setError("Elegí el tipo.")
    if (v.fecha && !validDate(v.fecha)) return setError("Revisá el día, el mes y el año.")
    const nombre = v.nombre.trim() || (v.tipo === "estudio" ? v.subtipo || "Estudio médico" : v.tipo === "control" ? "Control / turno" : "Trámite")
    setBusy(true)
    try {
      await state.write(null, { ...v, nombre, indicacion: ind === "otra" ? v.indicacion : ind, fecha: v.fecha || null, marcas: [] })
      toast("Guardado")
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const chip = (on: boolean) => `cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`
  return (
    <Card label="tr-form">
      <form
        id="form-tramite"
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <CardTitle id="tr-form" icon={Plus}>
          Agregar trámite o estudio
        </CardTitle>
        <ModeToggle />
        <fieldset>
          <legend className="cuidado-label">Tipo</legend>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["estudio", "Estudio médico"],
                ["control", "Control o turno"],
                ["tramite", "Trámite"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={v.tipo === k} className={chip(v.tipo === k)} onClick={() => setV((x) => ({ ...x, tipo: k }))}>
                {v.tipo === k && <Check className="h-4 w-4" aria-hidden="true" />}
                {l}
              </button>
            ))}
          </div>
        </fieldset>
        {v.tipo === "estudio" && (
          <>
            <div>
              <label className="cuidado-label" htmlFor="tr-subtipo">
                ¿Qué estudio?
              </label>
              <select className="cuidado-field" id="tr-subtipo" value={v.subtipo} onChange={set("subtipo")}>
                <option value="">Elegí un estudio</option>
                {ESTUDIOS.map((e) => (
                  <option key={e}>{e}</option>
                ))}
              </select>
            </div>
            <fieldset>
              <legend className="cuidado-label">¿Tiene alguna indicación especial?</legend>
              <div className="flex flex-wrap gap-2">
                {INDICACIONES.map(([key, label]) => (
                  <button type="button" key={key} aria-pressed={ind === key} className={chip(ind === key)} onClick={() => setInd(ind === key ? "" : key)}>
                    {ind === key && <Check className="h-4 w-4" aria-hidden="true" />}
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            {ind === "otra" && (
              <div>
                <label className="cuidado-label" htmlFor="tr-indicacion">
                  Indicación especial
                </label>
                <input className="cuidado-field" id="tr-indicacion" maxLength={300} value={v.indicacion} onChange={set("indicacion")} />
              </div>
            )}
          </>
        )}
        <div>
          <label className="cuidado-label" htmlFor="tr-nombre">
            Nombre o descripción (opcional)
          </label>
          <input className="cuidado-field" id="tr-nombre" placeholder="ej: Renovar receta, control anual" maxLength={300} value={v.nombre} onChange={set("nombre")} />
        </div>
        <DateParts id="tr-fecha" legend="Fecha" value={v.fecha} onChange={(x) => setV((y) => ({ ...y, fecha: x }))} />
        <div>
          <label className="cuidado-label" htmlFor="tr-frec">
            Cada cuánto
          </label>
          <select className="cuidado-field" id="tr-frec" value={v.frecuencia} onChange={set("frecuencia")}>
            {Object.entries(FREC).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="space-y-3">
          <legend className="cuidado-label">¿A quién avisar? (opcional)</legend>
          {(
            [
              ["destNom", "Nombre", "text", 120],
              ["destTel", "WhatsApp", "tel", 60],
              ["destMail", "Mail", "email", 320],
            ] as const
          ).map(([k, label, type, max]) => (
            <div key={k}>
              <label className="text-[0.875rem] text-care-muted" htmlFor={`tr-${k}`}>
                {label}
              </label>
              <input className="cuidado-field" id={`tr-${k}`} type={type} maxLength={max} value={v[k]} onChange={set(k)} />
            </div>
          ))}
        </fieldset>
        <FormError text={error} />
        <Actions busy={busy} onCancel={onDone} />
      </form>
    </Card>
  )
}

function TramiteRow({ t, state }: { t: CircleItem; state: CircleItemsState }) {
  const toast = useToast()
  const hoy = todayKey()
  const d = t.data
  const marcas = (Array.isArray(d.marcas) ? d.marcas : []) as string[]
  const prox = proxFecha(d)
  const hecho = marcas.includes(hoy)
  const vence = Boolean(prox && prox <= hoy && !hecho)
  const share = str(d.destTel).replace(/\D/g, "")
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{str(d.nombre)}</p>
          {d.indicacion ? <p className="text-care-muted">{str(d.indicacion)}</p> : null}
          <p className="num text-care-muted">
            {prox ? capital(longDay(prox)) : "Sin fecha"}
            {d.frecuencia !== "unico" ? ` · ${FREC[str(d.frecuencia) as keyof typeof FREC] ?? ""}` : ""}
          </p>
          {d.destNom ? <p className="text-[0.875rem] text-care-muted">Avisar a {str(d.destNom)}</p> : null}
        </div>
        {vence && <Tag tone="amber">vencido</Tag>}
        {hecho && (
          <Tag tone="green" icon={Check}>
            Hecho hoy
          </Tag>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`${hecho ? "cuidado-btn-ghost" : "cuidado-btn-outline"} ${btnSm}`}
          aria-pressed={hecho}
          onClick={() =>
            state
              .write(t, { ...d, marcas: hecho ? marcas.filter((m) => m !== hoy) : [...marcas, hoy] })
              .then(() => toast(hecho ? "Marca de hoy quitada" : "Marcado como hecho hoy"))
              .catch((e) => toast((e as Error).message, "error"))
          }
        >
          {hecho ? "Quitar la marca de hoy" : <><Check className="h-5 w-5" aria-hidden="true" />Marcar como hecho hoy</>}
        </button>
        {(share || str(d.destMail)) && (
          <a
            href={share ? `https://wa.me/${share}?text=${encodeURIComponent(`Recordatorio: ${str(d.nombre)}${prox ? ` · ${prox.split("-").reverse().join("/")}` : ""}`)}` : `mailto:${str(d.destMail)}?subject=${encodeURIComponent(`Recordatorio: ${str(d.nombre)}`)}`}
            target="_blank"
            rel="noreferrer"
            className={`cuidado-btn-ghost ${btnSm}`}
          >
            <Send className="h-5 w-5" aria-hidden="true" />
            Enviar recordatorio
          </a>
        )}
      </div>
    </li>
  )
}

export function TramitesScreen({ patient, enabled }: { patient: CarePatientSummary; enabled: boolean }) {
  const params = useSearchParams()
  const [form, setForm] = useState(params.get("nuevo") === "1")
  const state = useCircleItems(patient, "tramite", enabled)
  const items = state.items ?? []
  const done = items.filter((t) => str(t.data.frecuencia) === "unico" && Array.isArray(t.data.marcas) && (t.data.marcas as string[]).length > 0 && !(t.data.marcas as string[]).includes(todayKey()))
  const pending = items.filter((t) => !done.includes(t)).sort((a, b) => (proxFecha(a.data) ?? "9").localeCompare(proxFecha(b.data) ?? "9"))
  return (
    <ScreenBody>
      <PageHead
        title="Trámites y estudios"
        sub={patient.name}
        back={hubBack(patient)}
        actions={
          !form && (
            <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => setForm(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              Agregar trámite o estudio
            </button>
          )
        }
      />
      {form && <TramiteForm state={state} onDone={() => setForm(false)} />}
      {state.error && <ErrorBox onRetry={() => void state.reload()}>{state.error}</ErrorBox>}
      {state.items && items.length === 0 && !form && <Empty>Todavía no agregaste trámites ni estudios.</Empty>}
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        {pending.length > 0 && (
          <Card label="tr-pend">
            <CardTitle id="tr-pend" icon={FlaskConical}>
              Próximos y pendientes
            </CardTitle>
            <ul className="mt-1 divide-y divide-care-line" id="tramites-lista">
              {pending.map((t) => (
                <TramiteRow key={t.id} t={t} state={state} />
              ))}
            </ul>
          </Card>
        )}
        {done.length > 0 && (
          <Card label="tr-done">
            <CardTitle id="tr-done" icon={CheckCircle2}>
              Hechos
            </CardTitle>
            <ul className="mt-1 divide-y divide-care-line">
              {done.map((t) => (
                <TramiteRow key={t.id} t={t} state={state} />
              ))}
            </ul>
          </Card>
        )}
      </div>
    </ScreenBody>
  )
}
