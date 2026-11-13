"use client"
import { useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { CalendarDays, Check, CheckCircle2, ClipboardList, FlaskConical, History, Mail, MessageCircle, Mic, Pencil, Phone, Pill, Plus, Send, Stethoscope, Trash2 } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { CircleItem } from "@/lib/care/quick-items"
import { validDate, type CareInstruction, type InstructionsT } from "@/lib/care/instructions"
import { instructionTitle } from "../instruction-summary"
import { indicacionesDe, mismoMedico, opcionesMedicos } from "@/lib/care/professional-match"
import { useInstructions } from "../proto/use-instructions"
import { useToast } from "../proto/shell"
import { firstName } from "../proto/people"
import { useCircleItems, proxFecha, type CircleItemsState } from "../proto/items"
import { useOwnTurnos, usePersonalProfile } from "../proto/profile"
import { Card, CardTitle, DateParts, Empty, ErrorBox, Especialidad, ModeToggle, Note, PageHead, ScreenBody, Tag, btnSm } from "./ui"
import { circleBase, untilText } from "./hub"
import { CargarPorVoz } from "../voz/cargar-por-voz"
import { horaTexto } from "@/lib/care/voz"
import { textoCatalogo } from "@/lib/care/catalogos"
import type { AppLocale } from "@/lib/i18n/config"
import { useFormat } from "@/lib/i18n/use-format"
import type { Translator } from "@/lib/i18n/types"
import type { Messages } from "@/messages"

// Turnos y médicos, y trámites y estudios (mockup 17), sobre los ítems compartidos del círculo.
// Los turnos propios («Yo») viven en el perfil personal, con la misma forma.

const str = (v: unknown) => (typeof v === "string" ? v : "")
const todayKey = () => new Date().toLocaleDateString("en-CA")
type T = Translator<"careAppointments">
type Format = ReturnType<typeof useFormat>
// «Lunes, 2 de noviembre de 2026» / «Monday, November 2, 2026».
const longDay = (t: T, f: Format, v: string) => (v ? f.capitalize(f.dateTime(new Date(v + "T12:00:00"), { weekday: "long", day: "numeric", month: "long", year: "numeric" })) : t("noDate"))
const especialidad = (locale: AppLocale, v: unknown) => textoCatalogo(locale, "especialidades", str(v))

// Catálogos de trámites y estudios (antes en proto/items): lo guardado sigue en español (código o nombre) y se muestra
// con careAppointments.paperwork.* en el idioma de la persona (ADR-042: nunca se traduce al escribir).
type NombreGuardado = keyof Messages["careAppointments"]["paperwork"]["names"]
// Estudios del selector, en su orden: el valor guardado (español) → su texto.
const ESTUDIOS: Record<string, NombreGuardado> = {
  "Análisis de sangre": "bloodTest",
  "Análisis de orina": "urineTest",
  Ecocardiograma: "echocardiogram",
  Electrocardiograma: "electrocardiogram",
  Radiografía: "xRay",
  Tomografía: "ctScan",
  "Resonancia magnética": "mri",
  "Ecografía abdominal": "abdominalUltrasound",
  "Ecografía pelviana": "pelvicUltrasound",
  "Ecografía tiroidea": "thyroidUltrasound",
  "Densitometría ósea": "boneDensity",
  Colonoscopía: "colonoscopy",
  Endoscopía: "endoscopy",
  Mamografía: "mammogram",
  PAP: "pap",
  Otro: "other",
}
// Nombres que se guardan cuando no se escribe uno (también en español).
const NOMBRES: Record<string, NombreGuardado> = { ...ESTUDIOS, "Estudio médico": "medicalTest", "Control / turno": "checkup", Trámite: "paperwork" }
/** Nombre de un trámite para mostrar: el de catálogo en el idioma de la persona; el escrito, tal cual. */
export const tramiteNombre = (t: T, nombre: string) => (Object.hasOwn(NOMBRES, nombre) ? t(`paperwork.names.${NOMBRES[nombre]}`) : nombre)
// Indicaciones especiales: el código guardado → su texto (botón y lista).
type Preparacion = keyof Messages["careAppointments"]["paperwork"]["storedPrep"]
const INDICACIONES: Record<string, Preparacion | "other"> = { "ayuno 6hs": "fast6", "ayuno 8hs": "fast8", "ayuno 12hs": "fast12", "no tomar medicación antes": "noMeds", "vejiga llena": "fullBladder", otra: "other" }
/** La indicación guardada para mostrar: un código conocido en el idioma de la persona; la escrita, tal cual. */
export function tramiteIndicacion(t: T, indicacion: string) {
  const k = Object.hasOwn(INDICACIONES, indicacion) ? INDICACIONES[indicacion] : null
  return k && k !== "other" ? t(`paperwork.storedPrep.${k}`) : indicacion
}
// Frecuencias guardadas (lib/care/hoy.ts las usa para la próxima fecha) → su texto.
const FREC = { unico: "once", semanal: "weekly", mensual: "monthly", "2meses": "twoMonths", "6meses": "sixMonths", anual: "yearly" } as const
const frecuenciaTexto = (t: T, f: string) => (Object.hasOwn(FREC, f) ? t(`paperwork.frequency.${FREC[f as keyof typeof FREC]}`) : "")

function FormError({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
      {text}
    </p>
  ) : null
}
function Actions({ busy, onCancel, label }: { busy: boolean; onCancel: () => void; label?: string }) {
  const t = useTranslations("careAppointments")
  const tc = useTranslations("common")
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row">
      <button type="button" className="cuidado-btn-outline" disabled={busy} onClick={onCancel}>
        {tc("ui.cancel")}
      </button>
      <button type="submit" className="cuidado-btn flex-1" disabled={busy}>
        {busy ? t("actions.saving") : (label ?? t("actions.save"))}
      </button>
    </div>
  )
}

/* ── Turnos ── */
// C3: `inicial` trae lo entendido por voz para corregirlo antes de guardar.
function TurnoForm({ state, medicos, item, inicial, yo, onDone }: { state: CircleItemsState; medicos: string[]; item?: CircleItem; inicial?: Record<string, unknown>; yo: boolean; onDone: () => void }) {
  const toast = useToast()
  const t = useTranslations("careAppointments")
  const d = item?.data ?? inicial
  const [medico, setMedico] = useState(str(d?.medico))
  const [writing, setWriting] = useState(!medicos.length || Boolean(d?.medico && !medicos.includes(str(d.medico))))
  const [esp, setEsp] = useState(str(d?.especialidad))
  const [fecha, setFecha] = useState(str(d?.fecha))
  const [hora, setHora] = useState(str(d?.hora))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function save() {
    if (!medico.trim()) return setError(t("appointment.chooseDoctor"))
    if (fecha && !validDate(fecha)) return setError(t("appointment.checkDate"))
    setBusy(true)
    try {
      await state.write(item ?? null, { ...(item?.data ?? {}), medico: medico.trim(), especialidad: esp, fecha: fecha || null, hora: hora || null })
      toast(t("appointment.saved"))
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card label="turno-form" /* i18n-ignore: id del título */>
      <form
        id={yo ? "form-turno-propio" : "form-turno-familiar"}
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <CardTitle id="turno-form" icon={CalendarDays}>
          {yo ? t("appointment.newOwn") : t("appointment.new")}
        </CardTitle>
        {!yo && <ModeToggle />}
        {medicos.length > 0 && (
          <div>
            <label className="cuidado-label" htmlFor="tf-medico-sel">
              {t("appointment.doctor")}
            </label>
            <select className="cuidado-field" id="tf-medico-sel" value={writing ? "__otro__" : medico} onChange={(e) => (e.target.value === "__otro__" ? (setWriting(true), setMedico("")) : (setWriting(false), setMedico(e.target.value)))}>
              <option value="">{t("appointment.choose")}</option>
              {medicos.map((m) => (
                <option key={m}>{m}</option>
              ))}
              <option value="__otro__">{t("appointment.otherDoctor")}</option>
            </select>
          </div>
        )}
        {writing && (
          <div>
            <label className="cuidado-label" htmlFor="tf-medico">
              {medicos.length ? t("appointment.doctorName") : t("appointment.doctor")}
            </label>
            <input className="cuidado-field" id="tf-medico" maxLength={200} value={medico} onChange={(e) => setMedico(e.target.value)} />
          </div>
        )}
        <Especialidad id="tf-esp" value={esp} onChange={setEsp} />
        <DateParts id="tf-fecha" legend={t("appointment.date")} value={fecha} onChange={setFecha} />
        <div>
          <label className="cuidado-label" htmlFor="tf-hora">
            {t("appointment.time")}
          </label>
          <input className="cuidado-field num" style={{ maxWidth: "10rem" }} id="tf-hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
        </div>
        <FormError text={error} />
        <Actions busy={busy} onCancel={onDone} label={t("appointment.save")} />
      </form>
    </Card>
  )
}

function PastTurno({ turno, state }: { turno: CircleItem; state: CircleItemsState }) {
  const toast = useToast()
  const t = useTranslations("careAppointments")
  const tc = useTranslations("common")
  const [step, setStep] = useState<"ask" | "detail" | null>(null)
  const [ind, setInd] = useState("")
  const [busy, setBusy] = useState(false)
  const d = turno.data
  async function save(realizado: boolean, indicaciones?: string) {
    setBusy(true)
    try {
      await state.write(turno, { ...turno.data, realizado, ...(indicaciones !== undefined ? { indicaciones } : {}) })
      toast(realizado ? t("appointment.markedDone") : t("appointment.markedNotDone"))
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
          {d.realizado ? t("appointment.happened") : t("appointment.didNotHappen")}
        </Tag>
        {d.indicaciones ? <p className="care-literal w-full text-[0.9375rem]">{t("appointment.instructed", { text: str(d.indicaciones) })}</p> : null}
      </div>
    )
  if (step === "detail")
    return (
      <div className="space-y-3">
        <div>
          <label className="cuidado-label" htmlFor={`ind-${turno.id}`}>
            {t("appointment.whatInstructed")}
          </label>
          <textarea className="cuidado-field" id={`ind-${turno.id}`} rows={2} maxLength={2000} value={ind} onChange={(e) => setInd(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy} onClick={() => void save(true, ind.trim())}>
            {t("actions.save")}
          </button>
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setStep(null)}>
            {tc("ui.cancel")}
          </button>
        </div>
      </div>
    )
  return (
    <fieldset>
      <legend className="text-[0.9375rem]">{t("appointment.didItHappen")}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setStep("detail")}>
          <Check className="h-5 w-5" aria-hidden="true" />
          {t("appointment.yesHappened")}
        </button>
        <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => void save(false)}>
          {t("appointment.didNotHappen")}
        </button>
      </div>
    </fieldset>
  )
}

function TurnosCards({ state, patient, yo }: { state: CircleItemsState; patient: CarePatientSummary | null; yo: boolean }) {
  const t = useTranslations("careAppointments")
  const tt = useTranslations("careToday")
  const locale = useLocale()
  const f = useFormat()
  const hoy = todayKey()
  const all = [...(state.items ?? [])]
  const prox = all.filter((t) => str(t.data.fecha) >= hoy && str(t.data.fecha)).sort((a, b) => `${str(a.data.fecha)}${str(a.data.hora)}`.localeCompare(`${str(b.data.fecha)}${str(b.data.hora)}`))
  const past = all.filter((t) => !str(t.data.fecha) || str(t.data.fecha) < hoy).sort((a, b) => str(b.data.fecha).localeCompare(str(a.data.fecha)))
  const when = (x: CircleItem) => `${longDay(t, f, str(x.data.fecha))}${x.data.hora ? ` · ${horaTexto(locale, str(x.data.hora))}` : ""}`
  const name = (x: CircleItem) => `${str(x.data.medico) || t("appointment.fallbackName")}${x.data.especialidad ? ` · ${especialidad(locale, x.data.especialidad)}` : ""}`
  return (
    <>
      <Card label="t-prox" /* i18n-ignore: id del título */>
        <CardTitle id="t-prox" icon={CalendarDays}>
          {t("appointment.upcoming")}
        </CardTitle>
        {state.error && (
          <div className="mt-3">
            <ErrorBox onRetry={() => void state.reload()}>{state.error}</ErrorBox>
          </div>
        )}
        {state.items && prox.length === 0 && <p className="mt-2 text-care-muted">{t("appointment.noUpcoming")}</p>}
        <ul className="mt-1 divide-y divide-care-line">
          {prox.map((x) => (
            <li key={x.id} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{name(x)}</p>
                <p className="num text-care-muted">{when(x)}</p>
                {x.data.direccion ? <p className="text-[0.9375rem] text-care-muted">{str(x.data.direccion)}</p> : null}
              </div>
              <Tag tone="amber">{untilText(str(x.data.fecha), tt)}</Tag>
            </li>
          ))}
        </ul>
      </Card>
      {past.length > 0 && (
        <Card label="t-past" /* i18n-ignore: id del título */>
          <CardTitle id="t-past" icon={History}>
            {t("appointment.past")}
          </CardTitle>
          <ul className="mt-1 divide-y divide-care-line">
            {past.map((x) => (
              <li key={x.id} className="space-y-3 py-3">
                <div>
                  <p className="font-medium">{name(x)}</p>
                  <p className="num text-care-muted">{when(x)}</p>
                </div>
                <PastTurno turno={x} state={state} />
                {!yo && patient && x.data.realizado !== false && (
                  <Link href={`${circleBase(patient)}/indicaciones?nuevo=1`} className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
                    <Plus className="h-5 w-5" aria-hidden="true" />
                    {t("appointment.addInstructions")}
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
  const t = useTranslations("careAppointments")
  const [v, setV] = useState({ nombre: str(item?.data.nombre), especialidad: str(item?.data.especialidad), telefono: str(item?.data.telefono), mail: str(item?.data.mail), direccion: str(item?.data.direccion) })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }))
  async function save() {
    if (!v.nombre.trim()) return setError(t("doctors.enterName"))
    setBusy(true)
    try {
      await state.write(item ?? null, v)
      toast(t("doctors.saved"))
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
      <p className="font-medium">{item ? t("doctors.editTitle", { name: str(item.data.nombre) }) : t("doctors.newTitle")}</p>
      <ModeToggle />
      {(
        [
          ["nombre", "name", "text", 200],
          ["telefono", "phone", "tel", 60],
          ["mail", "mail", "email", 320],
          ["direccion", "address", "text", 300],
        ] as const
      ).map(([k, label, type, max]) => (
        <div key={k}>
          <label className="cuidado-label" htmlFor={`${fid}-${k}`}>
            {t(`doctors.${label}`)}
          </label>
          <input className="cuidado-field" id={`${fid}-${k}`} type={type} maxLength={max} value={v[k]} onChange={set(k)} />
        </div>
      ))}
      <Especialidad id={`${fid}-esp`} value={v.especialidad} onChange={(x) => setV((y) => ({ ...y, especialidad: x }))} />
      <FormError text={error} />
      <Actions busy={busy} onCancel={onDone} label={t("doctors.save")} />
    </form>
  )
}

// CU-10: cada médico muestra lo que indicó (medicación e indicaciones que lo nombran) y los nombrados
// en una indicación que todavía no están en la lista se pueden sumar con un toque.
const indicacionTitulo = (r: CareInstruction, ti: InstructionsT) => (r.current.content.kind === "general" ? (r.current.content.receivedText ?? instructionTitle(r.current.content, ti)) : instructionTitle(r.current.content, ti))
function Medicos({ state, who, records, circleId }: { state: CircleItemsState; who: string; records: CareInstruction[] | null; circleId: string | null }) {
  const toast = useToast()
  const t = useTranslations("careAppointments")
  const ti = useTranslations("careInstructions")
  const locale = useLocale()
  const nombres = (state.items ?? []).map((m) => str(m.data.nombre))
  const activos = (records ?? []).filter((r) => r.current.state !== "archived")
  const sueltos = state.items && records ? opcionesMedicos([], activos.map((r) => r.current.content.professional)).filter((p) => !nombres.some((n) => mismoMedico(n, p))) : []
  const [form, setForm] = useState(false)
  const [edit, setEdit] = useState<string | null>(null)
  const [remove, setRemove] = useState<string | null>(null)
  return (
    <Card label="t-med" /* i18n-ignore: id del título */>
      <CardTitle
        id="t-med"
        icon={Stethoscope}
        extra={
          !form && (
            <button type="button" className="cuidado-btn-ghost text-[0.9375rem]" onClick={() => setForm(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t("doctors.add")}
            </button>
          )
        }
      >
        {t("doctors.title", { name: who })}
      </CardTitle>
      {form && (
        <div className="mt-3">
          <MedicoForm state={state} onDone={() => setForm(false)} />
        </div>
      )}
      {state.items && state.items.length === 0 && !form && <p className="mt-2 text-care-muted">{t("doctors.empty")}</p>}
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
                <p className="font-medium">{str(d.nombre) || t("doctors.fallbackName")}</p>
                <p className="text-care-muted">{[especialidad(locale, d.especialidad), str(d.direccion)].filter(Boolean).join(" · ") || t("doctors.noSpecialty")}</p>
              </div>
              {circleId && indicacionesDe(str(d.nombre), activos).length > 0 && (
                <div>
                  <p className="text-[0.9375rem] text-care-muted">{t("doctors.instructed")}</p>
                  <ul className="mt-1 flex flex-wrap gap-2" aria-label={t("doctors.instructedBy", { name: str(d.nombre) })}>
                    {indicacionesDe(str(d.nombre), activos).map((r) => (
                      <li key={r.id}>
                        <Link href={`/cuidado/${circleId}/${r.current.content.kind === "medication" ? "medicacion" : "indicaciones"}?ver=${r.id}`} className="cuidado-chip border border-care-line-strong bg-care-surface">
                          {r.current.content.kind === "medication" ? <Pill className="h-4 w-4" aria-hidden="true" /> : <ClipboardList className="h-4 w-4" aria-hidden="true" />}
                          {indicacionTitulo(r, ti)}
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
                      {t("doctors.call", { phone: str(d.telefono) })}
                    </a>
                  )}
                  {tel && (
                    <a href={`https://wa.me/${tel}`} target="_blank" rel="noreferrer" className={`cuidado-btn-outline ${btnSm}`}>
                      <MessageCircle className="h-5 w-5" aria-hidden="true" />
                      {"WhatsApp"}
                    </a>
                  )}
                  {d.mail ? (
                    <a href={`mailto:${str(d.mail)}`} className={`cuidado-btn-outline ${btnSm}`}>
                      <Mail className="h-5 w-5" aria-hidden="true" />
                      {t("doctors.mailButton")}
                    </a>
                  ) : null}
                </div>
              )}
              {remove === m.id ? (
                <div role="group" aria-label={t("doctors.deleteLabel", { name: str(d.nombre) })} className="flex flex-wrap items-center gap-2">
                  <p className="w-full">{t("doctors.deleteQuestion", { name: str(d.nombre) })}</p>
                  <button
                    type="button"
                    className={`cuidado-btn ${btnSm}`}
                    onClick={() =>
                      state
                        .write(m, null, true)
                        .then(() => toast(t("doctors.deleted")))
                        .catch((e) => toast((e as Error).message, "error"))
                    }
                  >
                    {t("actions.yesDelete")}
                  </button>
                  <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => setRemove(null)}>
                    {t("actions.no")}
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={() => setEdit(m.id)}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    {t("actions.edit")}
                  </button>
                  <button type="button" className={`cuidado-btn-ghost ${btnSm} !text-care-danger-ink hover:!bg-care-danger-soft`} aria-label={t("doctors.deleteLabel", { name: str(d.nombre) })} onClick={() => setRemove(m.id)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    {t("actions.delete")}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {sueltos.length > 0 && (
        <div className="mt-4 space-y-2 rounded-2xl border border-dashed border-care-line-strong p-4">
          <p className="font-medium">{t("doctors.namedTitle")}</p>
          <p className="text-[0.9375rem] text-care-muted">{t("doctors.namedHint")}</p>
          <ul className="flex flex-wrap gap-2">
            {sueltos.map((p) => (
              <li key={p}>
                <button
                  type="button"
                  className={`cuidado-btn-outline ${btnSm}`}
                  onClick={() =>
                    state
                      .write(null, { nombre: p, especialidad: "", telefono: "", mail: "", direccion: "" })
                      .then(() => toast(t("doctors.saved")))
                      .catch((e) => toast((e as Error).message, "error"))
                  }
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  {t("doctors.addNamed", { name: p })}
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
  const t = useTranslations("careAppointments")
  const params = useSearchParams()
  const [form, setForm] = useState(params.get("nuevo") === "1")
  const toast = useToast()
  // C3 (ADR-039): «Cargar por voz».
  const [voz, setVoz] = useState(false)
  const [inicial, setInicial] = useState<Record<string, unknown> | undefined>(undefined)
  const turnos = useCircleItems(patient, "turno", enabled)
  const medicos = useCircleItems(patient, "medico", enabled)
  const instructions = useInstructions(patient, enabled, onDenied)
  const names = (medicos.items ?? []).map((m) => str(m.data.nombre)).filter(Boolean)
  const who = firstName(patient.name)
  return (
    <ScreenBody>
      <PageHead
        title={t("screen.title")}
        sub={patient.name}
        actions={
          !form && (
            <>
              <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => setForm(true)}>
                <Plus className="h-5 w-5" aria-hidden="true" />
                {t("screen.add")}
              </button>
              {!voz && (
                <button type="button" className="cuidado-btn-outline" disabled={!enabled} onClick={() => setVoz(true)}>
                  <Mic className="h-5 w-5" aria-hidden="true" />
                  {t("actions.addByVoice")}
                </button>
              )}
            </>
          )
        }
      />
      {voz && !form && (
        <CargarPorVoz
          kind="turno"
          persona={who}
          onGuardar={async (data) => {
            await turnos.write(null, data)
            toast(t("appointment.saved"))
            setVoz(false)
          }}
          onCorregir={(data) => {
            setInicial(data)
            setVoz(false)
            setForm(true)
          }}
          onCerrar={() => setVoz(false)}
        />
      )}
      {form && <TurnoForm state={turnos} medicos={names} inicial={inicial} yo={false} onDone={() => { setForm(false); setInicial(undefined) }} />}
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
        {t("screen.share")}
      </Link>
    </ScreenBody>
  )
}

/** Turnos propios de la cuenta («Yo»), guardados en el perfil personal. */
export function OwnTurnosScreen({ enabled }: { enabled: boolean }) {
  const t = useTranslations("careAppointments")
  const params = useSearchParams()
  const [form, setForm] = useState(params.get("nuevo") === "1")
  const profile = usePersonalProfile(enabled)
  const turnos = useOwnTurnos(profile)
  const cabecera = profile.data?.medicoCabecera?.nombre
  return (
    <ScreenBody>
      <PageHead
        title={t("screen.ownTitle")}
        sub={t("screen.ownSub")}
        actions={
          !form && (
            <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => setForm(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t("screen.add")}
            </button>
          )
        }
      />
      {form && <TurnoForm state={turnos} medicos={cabecera ? [cabecera] : []} yo onDone={() => setForm(false)} />}
      <TurnosCards state={turnos} patient={null} yo />
      <Note>{t("screen.ownNote")}</Note>
    </ScreenBody>
  )
}

/* ── Trámites y estudios ── */
function TramiteForm({ state, onDone }: { state: CircleItemsState; onDone: () => void }) {
  const toast = useToast()
  const t = useTranslations("careAppointments")
  const [v, setV] = useState({ tipo: "", subtipo: "", indicacion: "", nombre: "", fecha: "", frecuencia: "unico", destNom: "", destTel: "", destMail: "" })
  const [ind, setInd] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }))
  async function save() {
    if (!v.tipo) return setError(t("paperwork.chooseType"))
    if (v.fecha && !validDate(v.fecha)) return setError(t("paperwork.checkDate"))
    // Sin nombre escrito se guarda el de catálogo en español (se muestra traducido con tramiteNombre).
    // i18n-ignore: valores guardados
    const nombre = v.nombre.trim() || (v.tipo === "estudio" ? v.subtipo || "Estudio médico" : v.tipo === "control" ? "Control / turno" : "Trámite")
    setBusy(true)
    try {
      await state.write(null, { ...v, nombre, indicacion: ind === "otra" ? v.indicacion : ind, fecha: v.fecha || null, marcas: [] })
      toast(t("paperwork.saved"))
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const chip = (on: boolean) => `cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`
  return (
    <Card label="tr-form" /* i18n-ignore: id del título */>
      <form
        id="form-tramite"
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <CardTitle id="tr-form" icon={Plus}>
          {t("paperwork.add")}
        </CardTitle>
        <ModeToggle />
        <fieldset>
          <legend className="cuidado-label">{t("paperwork.type")}</legend>
          <div className="flex flex-wrap gap-2">
            {(["estudio", "control", "tramite"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={v.tipo === k} className={chip(v.tipo === k)} onClick={() => setV((x) => ({ ...x, tipo: k }))}>
                {v.tipo === k && <Check className="h-4 w-4" aria-hidden="true" />}
                {t(`paperwork.types.${k}`)}
              </button>
            ))}
          </div>
        </fieldset>
        {v.tipo === "estudio" && (
          <>
            <div>
              <label className="cuidado-label" htmlFor="tr-subtipo">
                {t("paperwork.whichStudy")}
              </label>
              <select className="cuidado-field" id="tr-subtipo" value={v.subtipo} onChange={set("subtipo")}>
                <option value="">{t("paperwork.chooseStudy")}</option>
                {Object.entries(ESTUDIOS).map(([valor, clave]) => (
                  <option key={valor} value={valor}>
                    {t(`paperwork.names.${clave}`)}
                  </option>
                ))}
              </select>
            </div>
            <fieldset>
              <legend className="cuidado-label">{t("paperwork.specialPrep")}</legend>
              <div className="flex flex-wrap gap-2">
                {Object.entries(INDICACIONES).map(([key, label]) => (
                  <button type="button" key={key} aria-pressed={ind === key} className={chip(ind === key)} onClick={() => setInd(ind === key ? "" : key)}>
                    {ind === key && <Check className="h-4 w-4" aria-hidden="true" />}
                    {t(`paperwork.prep.${label}`)}
                  </button>
                ))}
              </div>
            </fieldset>
            {ind === "otra" && (
              <div>
                <label className="cuidado-label" htmlFor="tr-indicacion">
                  {t("paperwork.specialInstruction")}
                </label>
                <input className="cuidado-field" id="tr-indicacion" maxLength={300} value={v.indicacion} onChange={set("indicacion")} />
              </div>
            )}
          </>
        )}
        <div>
          <label className="cuidado-label" htmlFor="tr-nombre">
            {t("paperwork.name")}
          </label>
          <input className="cuidado-field" id="tr-nombre" placeholder={t("paperwork.namePlaceholder")} maxLength={300} value={v.nombre} onChange={set("nombre")} />
        </div>
        <DateParts id="tr-fecha" legend={t("paperwork.date")} value={v.fecha} onChange={(x) => setV((y) => ({ ...y, fecha: x }))} />
        <div>
          <label className="cuidado-label" htmlFor="tr-frec">
            {t("paperwork.howOften")}
          </label>
          <select className="cuidado-field" id="tr-frec" value={v.frecuencia} onChange={set("frecuencia")}>
            {Object.entries(FREC).map(([k, l]) => (
              <option key={k} value={k}>
                {t(`paperwork.frequency.${l}`)}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="space-y-3">
          <legend className="cuidado-label">{t("paperwork.whoToTell")}</legend>
          {(
            [
              ["destNom", t("paperwork.contactName"), "text", 120],
              ["destTel", "WhatsApp", "tel", 60],
              ["destMail", t("paperwork.contactMail"), "email", 320],
            ] as const
          ).map(([k, label, type, max]) => (
            <div key={k}>
              <label className="text-[0.9375rem] text-care-muted" htmlFor={`tr-${k}`}>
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

function TramiteRow({ tramite, state }: { tramite: CircleItem; state: CircleItemsState }) {
  const toast = useToast()
  const t = useTranslations("careAppointments")
  const f = useFormat()
  const hoy = todayKey()
  const d = tramite.data
  const nombre = tramiteNombre(t, str(d.nombre))
  const marcas = (Array.isArray(d.marcas) ? d.marcas : []) as string[]
  const prox = proxFecha(d)
  const hecho = marcas.includes(hoy)
  const vence = Boolean(prox && prox <= hoy && !hecho)
  const share = str(d.destTel).replace(/\D/g, "")
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{nombre}</p>
          {d.indicacion ? <p className="text-care-muted">{tramiteIndicacion(t, str(d.indicacion))}</p> : null}
          <p className="num text-care-muted">
            {prox ? longDay(t, f, prox) : t("noDate")}
            {d.frecuencia !== "unico" ? ` · ${frecuenciaTexto(t, str(d.frecuencia))}` : ""}
          </p>
          {d.destNom ? <p className="text-[0.9375rem] text-care-muted">{t("paperwork.remind", { name: str(d.destNom) })}</p> : null}
        </div>
        {vence && <Tag tone="amber">{t("paperwork.overdue")}</Tag>}
        {hecho && (
          <Tag tone="green" icon={Check}>
            {t("paperwork.doneToday")}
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
              .write(tramite, { ...d, marcas: hecho ? marcas.filter((m) => m !== hoy) : [...marcas, hoy] })
              .then(() => toast(hecho ? t("paperwork.checkRemoved") : t("paperwork.checked")))
              .catch((e) => toast((e as Error).message, "error"))
          }
        >
          {hecho ? t("paperwork.removeCheck") : <><Check className="h-5 w-5" aria-hidden="true" />{t("paperwork.markDone")}</>}
        </button>
        {(share || str(d.destMail)) && (
          // El recordatorio que se comparte sale en el idioma de quien lo envía.
          <a
            href={share ? `https://wa.me/${share}?text=${encodeURIComponent(prox ? t("paperwork.reminderOn", { name: nombre, date: f.day(prox) }) : t("paperwork.reminder", { name: nombre }))}` : `mailto:${str(d.destMail)}?subject=${encodeURIComponent(t("paperwork.reminder", { name: nombre }))}`}
            target="_blank"
            rel="noreferrer"
            className={`cuidado-btn-ghost ${btnSm}`}
          >
            <Send className="h-5 w-5" aria-hidden="true" />
            {t("paperwork.sendReminder")}
          </a>
        )}
      </div>
    </li>
  )
}

export function TramitesScreen({ patient, enabled }: { patient: CarePatientSummary; enabled: boolean }) {
  const t = useTranslations("careAppointments")
  const params = useSearchParams()
  const [form, setForm] = useState(params.get("nuevo") === "1")
  const state = useCircleItems(patient, "tramite", enabled)
  const items = state.items ?? []
  const done = items.filter((t) => str(t.data.frecuencia) === "unico" && Array.isArray(t.data.marcas) && (t.data.marcas as string[]).length > 0 && !(t.data.marcas as string[]).includes(todayKey()))
  const pending = items.filter((t) => !done.includes(t)).sort((a, b) => (proxFecha(a.data) ?? "9").localeCompare(proxFecha(b.data) ?? "9"))
  return (
    <ScreenBody>
      <PageHead
        title={t("paperwork.title")}
        sub={patient.name}
        actions={
          !form && (
            <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => setForm(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t("paperwork.add")}
            </button>
          )
        }
      />
      {form && <TramiteForm state={state} onDone={() => setForm(false)} />}
      {state.error && <ErrorBox onRetry={() => void state.reload()}>{state.error}</ErrorBox>}
      {state.items && items.length === 0 && !form && <Empty>{t("paperwork.empty")}</Empty>}
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        {pending.length > 0 && (
          <Card label="tr-pend" /* i18n-ignore: id del título */>
            <CardTitle id="tr-pend" icon={FlaskConical}>
              {t("paperwork.pending")}
            </CardTitle>
            <ul className="mt-1 divide-y divide-care-line" id="tramites-lista">
              {pending.map((x) => (
                <TramiteRow key={x.id} tramite={x} state={state} />
              ))}
            </ul>
          </Card>
        )}
        {done.length > 0 && (
          <Card label="tr-done" /* i18n-ignore: id del título */>
            <CardTitle id="tr-done" icon={CheckCircle2}>
              {t("paperwork.done")}
            </CardTitle>
            <ul className="mt-1 divide-y divide-care-line">
              {done.map((x) => (
                <TramiteRow key={x.id} tramite={x} state={state} />
              ))}
            </ul>
          </Card>
        )}
      </div>
    </ScreenBody>
  )
}
