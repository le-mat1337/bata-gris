"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Camera, Check, ChevronRight, ClipboardList, FileText, History, List, Pause, Pencil, Pill, Play, Plus, Send, ShieldCheck, Trash2 } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { frequencies, type CareInstruction, type InstructionDetail } from "@/lib/care/instructions"
import { deliveryLabels } from "@/lib/care/deliveries"
import { InstructionEditor, type EditorSaved, type EditorTarget } from "../instruction-editor"
import { CareInstructionIntake } from "../instruction-intake"
import { InstructionSummary, actionLabels, calendar, instructionTitle, stateLabels, timestamp } from "../instruction-summary"
import { ProfessionalNote } from "../professional-source"
import { CareProvenance } from "../provenance"
import { CareReader } from "../care-reader"
import { CareAssistanceProvider, CareAssistanceSettings, CareAssistanceSimulation } from "../assistance-provider"
import { useToast } from "../proto/shell"
import { useInstructions, type InstructionsState } from "../proto/use-instructions"
import { useFollow, type FollowState } from "../proto/use-follow"
import { useCircleItems, type CircleItemsState } from "../proto/items"
import { mismoMedico, opcionesMedicos } from "@/lib/care/professional-match"
import { firstName } from "../proto/people"
import { ChecklistConfirm } from "../proto/habit-confirm"
import { Card, CardTitle, Dl, Empty, ErrorBox, Note, OriginTag, PageHead, ScreenBody, Tag, btnSm } from "./ui"
import { circleBase, hubBack } from "./hub"
import { lugarDe } from "@/lib/care/personal"

// Medicación e indicaciones (mockup 17): lista con la procedencia a la vista, detalle con la pauta, de
// dónde viene, notas e historia, y carga en dos pasos (completar y «Confirmá antes de guardar», CU-02).

type Kind = "medication" | "general"
const NOT_DAILY = new Set(["alarms", "followUp"])
const shortDate = (v: string | null) => (v ? new Date(v + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "short" }) : "")

export function professionalsOf(records: CareInstruction[] | null) {
  return [...new Set((records ?? []).map((r) => r.current.content.professional).filter((p): p is string => Boolean(p)))]
}
const titleOf = (r: CareInstruction) => (r.current.professionalSource ? (r.current.content.kind === "general" ? (r.current.content.receivedText ?? deliveryLabels[r.current.professionalSource.field]) : deliveryLabels[r.current.professionalSource.field]) : r.current.content.kind === "general" ? (r.current.content.receivedText ?? instructionTitle(r.current.content)) : instructionTitle(r.current.content))
function lineOf(r: CareInstruction) {
  const c = r.current.content,
    m = c.medication
  if (!m) return r.current.professionalSource ? null : [c.indicationDate ? `desde el ${shortDate(c.indicationDate)}` : null].filter(Boolean).join(" · ")
  const freq = m.frequency === "custom" ? m.customFrequency : m.frequency ? frequencies[m.frequency] : null
  return [freq ? freq.charAt(0).toUpperCase() + freq.slice(1) : null, [m.dose, m.unit].filter(Boolean).join(" ") || null, m.moment, m.startDate ? `desde el ${shortDate(m.startDate)}` : null, m.durationDays ? `${m.durationDays} días` : null].filter(Boolean).join(" · ")
}
type Notes = { text: string; patient: boolean; who: string }[]
function notesOf(record: CareInstruction, notas: CircleItemsState, patient: CarePatientSummary): Notes {
  const c = record.current
  const roleNotes = (notas.items ?? []).filter((i) => i.data.instructionId === record.id && String(i.data.texto ?? "").trim())
  if (roleNotes.length)
    return (["paciente", "cuidador"] as const).flatMap((rol) => roleNotes.filter((i) => i.data.rol === rol).map((i) => ({ text: String(i.data.texto), patient: rol === "paciente", who: i.updater.name })))
  const legacy = c.content.note ? { text: c.content.note, author: c.noteAuthor } : c.familyNote ? { text: c.familyNote.text, author: c.familyNote.author } : null
  return legacy ? [{ text: legacy.text, patient: legacy.author?.name.trim().toLowerCase() === patient.name.trim().toLowerCase(), who: legacy.author?.name ?? "" }] : []
}
function NoteList({ notes }: { notes: Notes }) {
  if (!notes.length) return null
  return (
    <ul className="mt-3 space-y-2">
      {notes.map((n, i) => (
        <li key={i} className={`rounded-xl p-3 ${n.patient ? "bg-care-rose-soft" : "bg-care-bg2"}`}>
          <p className="text-[0.8125rem] text-care-muted">{n.patient ? "Nota de la persona cuidada" : `Nota de ${n.who ? firstName(n.who) : "quien cuida"} (cuidado)`}</p>
          <p className="care-literal">{n.text}</p>
        </li>
      ))}
    </ul>
  )
}

function ItemCard({ record, kind, follow, notas, patient, enabled, onEdit, onOrganize, organizing }: { record: CareInstruction; kind: Kind; follow: FollowState; notas: CircleItemsState; patient: CarePatientSummary; enabled: boolean; onEdit: (t: EditorTarget) => void; onOrganize: () => void; organizing: boolean }) {
  const router = useRouter()
  const c = record.current
  const paused = c.state === "suspended"
  const schedule = follow.schedules.find((s) => s.instructionId === record.id && !s.closedAt)
  const daily = kind === "general" && (!c.professionalSource || !NOT_DAILY.has(c.professionalSource.field))
  const line = lineOf(record)
  const Icon = kind === "medication" ? Pill : ClipboardList
  return (
    <li className="cuidado-card p-5">
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${paused ? "bg-care-bg2 text-care-muted" : kind === "medication" ? "bg-care-green-soft text-care-green-ink" : "bg-care-purple-soft text-care-purple-ink"}`} aria-hidden="true">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="care-literal text-[1.0625rem] font-medium">{titleOf(record)}</h2>
          {line && <p className="text-care-muted">{line}</p>}
          {record.current.professionalSource && kind === "medication" && c.content.receivedText && <p className="care-literal text-care-muted">{c.content.receivedText}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <OriginTag record={record} />
            {paused && (
              <Tag tone="amber" icon={Pause}>
                Pausado
              </Tag>
            )}
            {kind === "general" && (schedule ? <Tag tone="green">En el checklist diario · desde el {shortDate(schedule.config.start)}</Tag> : <Tag>Sin seguimiento diario</Tag>)}
          </div>
        </div>
      </div>
      {kind === "medication" && <NoteList notes={notesOf(record, notas, patient)} />}
      {organizing && (
        <div className="mt-3">
          <ChecklistConfirm record={record} follow={follow} onDone={onOrganize} onCancel={onOrganize} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2 border-t border-care-line pt-3">
        <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => router.push(`?ver=${record.id}`, { scroll: true })}>
          Ver detalle
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
        {daily && c.state === "active" && !schedule && !organizing && (
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={!enabled} onClick={onOrganize}>
            <List className="h-5 w-5" aria-hidden="true" />
            Organizar como checklist
          </button>
        )}
        {c.state !== "archived" && (
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={!enabled} onClick={() => onEdit({ kind, record, action: paused ? "resume" : "suspend" })}>
            {paused ? <Play className="h-5 w-5" aria-hidden="true" /> : <Pause className="h-5 w-5" aria-hidden="true" />}
            {paused ? "Reanudar" : "Pausar"}
          </button>
        )}
        {c.state !== "archived" && (
          <button type="button" className={`cuidado-btn-ghost ${btnSm} !text-care-danger-ink hover:!bg-care-danger-soft`} disabled={!enabled} onClick={() => onEdit({ kind, record, action: "archive" })} aria-label={`Sacar de la lista: ${titleOf(record)}`}>
            <Trash2 className="h-5 w-5" aria-hidden="true" />
            Sacar de la lista
          </button>
        )}
      </div>
    </li>
  )
}

const FILTERS = [
  ["active", "En curso"],
  ["suspended", "Pausados"],
  ["all", "Todos"],
] as const

function Detail({ id, kind, patient, state, notas, doctors, enabled, onDenied, onEdit, back }: { id: string; kind: Kind; patient: CarePatientSummary; state: InstructionsState; notas: CircleItemsState; doctors: string[]; enabled: boolean; onDenied: () => void; onEdit: (t: EditorTarget) => void; back: string }) {
  const record = state.records?.find((r) => r.id === id)
  const [detail, setDetail] = useState<InstructionDetail | null>(null)
  const [error, setError] = useState("")
  const { readDetail } = state
  const recordId = record?.id,
    version = record?.current.version
  useEffect(() => {
    if (!recordId) return
    let alive = true
    readDetail(recordId)
      .then((d) => alive && setDetail(d))
      .catch((x) => alive && setError((x as Error).message))
    return () => {
      alive = false
    }
  }, [recordId, version, readDetail])
  if (!state.records) return <div className="cuidado-skel h-40" aria-hidden="true" />
  if (!record) return <ErrorBox>No encontramos esta carga. Puede haberse sacado de la lista.</ErrorBox>
  const c = record.current,
    m = c.content.medication,
    prof = record.origin === "professional_delivery"
  const paused = c.state === "suspended"
  const pauta: [string, string][] = m
    ? [
        ["Frecuencia", m.frequency === "custom" ? (m.customFrequency ?? "No informada") : m.frequency ? frequencies[m.frequency] : "No informada"],
        ["Dosis", [m.dose, m.unit].filter(Boolean).join(" ") || "No informada"],
        ["Momento", m.moment || "No informado"],
        ["Desde", m.startDate ? calendar(m.startDate) : "No informado"],
        ["Duración", m.durationDays ? `${m.durationDays} días${m.endDate ? ` · hasta el ${calendar(m.endDate)}` : ""}` : m.endDate ? `Hasta el ${calendar(m.endDate)}` : "No informada"],
        ["Estado", stateLabels[c.state]],
      ]
    : [["Estado", stateLabels[c.state]], ["Fecha de la indicación", calendar(c.content.indicationDate)]]
  const listen = [`${titleOf(record)}.`, ...pauta.map(([k, v]) => `${k}: ${v}.`), prof ? `Publicó ${c.content.professional || "el profesional"}.` : `Carga familiar revisada por ${c.reviewer.name}.`]
  return (
    <>
      <PageHead
        title={titleOf(record)}
        sub={kind === "medication" ? `Medicación de ${firstName(patient.name)}` : `Indicaciones de ${firstName(patient.name)}`}
        back={{ href: back, label: kind === "medication" ? "Medicación" : "Indicaciones" }}
        actions={
          record.origin === "manual_family" && c.state !== "archived" ? (
            <button type="button" className="cuidado-btn-outline" disabled={!enabled} onClick={() => onEdit({ kind, record, action: "correct" })}>
              <Pencil className="h-5 w-5" aria-hidden="true" />
              Corregir carga
            </button>
          ) : undefined
        }
      />
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-5">
          <Card label="pauta">
            <CardTitle id="pauta" icon={kind === "medication" ? Pill : ClipboardList}>
              {kind === "medication" ? "Cómo se toma" : "Qué se indicó"}
            </CardTitle>
            {!m && <p className="care-literal mt-3">{c.content.receivedText}</p>}
            <div className="mt-3">
              <Dl rows={pauta} />
            </div>
            <div className="mt-4">
              <CareReader label="Escuchar" sections={[{ title: titleOf(record), lines: listen }]} enabled={enabled} />
            </div>
          </Card>
          <Card label="proc">
            <CardTitle id="proc" icon={ShieldCheck}>
              De dónde viene
            </CardTitle>
            <div className="mt-3 flex flex-wrap gap-2">
              <OriginTag record={record} />
            </div>
            <div className="mt-3">
              <Dl
                rows={[
                  [
                    prof ? "Publicó" : "Profesional declarado",
                    // CU-10: si el médico está en «Turnos y médicos», se llega a sus datos desde acá.
                    c.content.professional && doctors.some((d) => mismoMedico(d, c.content.professional)) ? (
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="[overflow-wrap:anywhere]">{c.content.professional}</span>
                        <Link href={`/cuidado/${patient.circleId}/turnos#medicos`} className="text-[0.9375rem] font-normal text-care-purple-ink underline underline-offset-2">
                          Ver sus datos
                        </Link>
                      </span>
                    ) : (
                      c.content.professional || "No informado"
                    ),
                  ],
                  ["Fuente", c.content.source || "No informada"],
                  ["Fecha de la indicación", calendar(c.content.indicationDate) || "No informada"],
                  ["Revisó", `${c.reviewer.name} · versión ${c.version}`],
                ]}
              />
            </div>
            {record.deliveryStatus && record.deliveryStatus.state !== "available" && <p className="mt-3 rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]">Fuente {record.deliveryStatus.state === "withdrawn" ? "retirada" : "reemplazada"}. No indica suspender el tratamiento. Revisá «Lo último del médico».</p>}
            {detail?.current.attachment && (
              <button type="button" className={`cuidado-btn-outline mt-4 ${btnSm}`} onClick={() => state.download(detail.current).catch((x) => setError((x as Error).message))}>
                <FileText className="h-5 w-5" aria-hidden="true" />
                {detail.current.attachment.name}
              </button>
            )}
            <p className="mt-3 text-[0.875rem] text-care-muted">{prof ? "Viene de una consulta en Bata Gris." : "Es una carga familiar revisada: no reemplaza la indicación del médico."}</p>
            {detail && <div className="mt-3">{prof ? <ProfessionalNote circleId={patient.circleId} instructionId={detail.id} revision={detail.current} enabled={enabled} onDenied={onDenied} onSaved={() => void state.reload()} /> : <CareProvenance target="instruction" id={detail.id} />}</div>}
          </Card>
        </div>
        <div className="min-w-0 space-y-5">
          {kind === "medication" && (
            <Card label="notas">
              <CardTitle id="notas">Notas</CardTitle>
              {notesOf(record, notas, patient).length ? <NoteList notes={notesOf(record, notas, patient)} /> : <p className="mt-2 text-care-muted">Sin notas. Se agregan al corregir la carga.</p>}
            </Card>
          )}
          <Card label="hist">
            <CardTitle id="hist" icon={History}>
              Historia
            </CardTitle>
            {error && <p role="alert" className="mt-3 text-care-danger-ink">{error}</p>}
            {!detail && !error && <div className="cuidado-skel mt-3 h-16" aria-hidden="true" />}
            {detail && (
              <ol className="mt-3 space-y-3">
                {detail.revisions.map((r) => (
                  <li key={r.version}>
                    <details>
                      <summary className="flex min-h-11 cursor-pointer items-center">
                        <span className="flex min-w-0 flex-col">
                          <span className="font-medium">
                            Versión {r.version} · {actionLabels[r.action]}
                          </span>
                          <span className="text-[0.875rem] text-care-muted">
                            {r.reviewer.name} · {timestamp(r.reviewer.at)}
                          </span>
                        </span>
                      </summary>
                      {r.reason && <p className="care-literal mt-1">Cambio informado: {r.reason}</p>}
                      <InstructionSummary content={r.content} revision={r} />
                    </details>
                  </li>
                ))}
                <li className="text-[0.875rem] text-care-muted">
                  Creó {detail.creator.name} · {timestamp(detail.creator.at)}
                </li>
              </ol>
            )}
          </Card>
        </div>
      </div>
      {c.state !== "archived" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={!enabled} onClick={() => onEdit({ kind, record, action: paused ? "resume" : "suspend" })}>
            {paused ? <Play className="h-5 w-5" aria-hidden="true" /> : <Pause className="h-5 w-5" aria-hidden="true" />}
            {paused ? "Reanudar" : "Pausar"}
          </button>
          <button type="button" className={`cuidado-btn-ghost ${btnSm} !text-care-danger-ink hover:!bg-care-danger-soft`} disabled={!enabled} onClick={() => onEdit({ kind, record, action: "archive" })}>
            <Trash2 className="h-5 w-5" aria-hidden="true" />
            Sacar de la lista
          </button>
        </div>
      )}
    </>
  )
}

export function InstructionsScreen({ kind, patient, enabled, onDenied }: { kind: Kind; patient: CarePatientSummary; enabled: boolean; onDenied: () => void }) {
  const toast = useToast()
  const router = useRouter()
  const params = useSearchParams()
  const ver = params.get("ver")
  const state = useInstructions(patient, enabled, onDenied)
  const follow = useFollow(patient, enabled, onDenied)
  const notas = useCircleItems(patient, "nota_rol", enabled)
  // CU-10: los médicos de «Turnos y médicos» son las primeras opciones de «Médico que lo indicó».
  const medicos = useCircleItems(patient, "medico", enabled)
  const doctors = (medicos.items ?? []).map((d) => (typeof d.data.nombre === "string" ? d.data.nombre : "")).filter(Boolean)
  const [editor, setEditor] = useState<EditorTarget | null>(params.get("nuevo") === "1" ? { kind, action: "create" } : null)
  const [intake, setIntake] = useState(false)
  const [organize, setOrganize] = useState<string | null>(null)
  const [filter, setFilter] = useState<"active" | "suspended" | "all">("all")
  const base = `${circleBase(patient)}/${kind === "medication" ? "medicacion" : "indicaciones"}`
  const rol = patient.role === "patient" ? "paciente" : "cuidador"
  const noteOf = (id: string | undefined, r: string) => (id ? (notas.items ?? []).find((i) => i.data.instructionId === id && i.data.rol === r) : undefined)
  const all = (state.records ?? []).filter((r) => r.current.content.kind === kind && r.current.state !== "archived")
  const count = (f: "active" | "suspended") => all.filter((r) => r.current.state === f).length
  const list = filter === "all" ? [...all].sort((a, b) => Number(a.current.state !== "active") - Number(b.current.state !== "active")) : all.filter((r) => r.current.state === filter)
  const label = kind === "medication" ? "Medicación" : "Indicaciones"
  async function saved(s: EditorSaved) {
    setEditor(null)
    await state.reload()
    if (s.addDoctor)
      await medicos
        .write(null, { nombre: s.addDoctor, especialidad: "", telefono: "", mail: "", direccion: "" })
        .catch(() => toast(`Se guardó, pero no pudimos sumar a ${s.addDoctor} a «Turnos y médicos». Cargalo desde ahí.`, "error"))
    if (kind === "medication") {
      toast(s.action === "create" ? "Medicamento guardado" : s.action === "archive" ? "Medicamento sacado de la lista" : s.action === "suspend" ? "Medicamento pausado" : "Cambio guardado")
      // La nota propia también queda como nota de su rol (la compartida sigue en la indicación).
      if ((s.action === "create" || s.action === "correct") && (s.note ?? "") !== String(noteOf(s.id, rol)?.data.texto ?? ""))
        await notas.write(noteOf(s.id, rol) ?? null, { instructionId: s.id, rol, texto: s.note ?? "" }).catch(() => toast("El medicamento se guardó, pero no la nota. Reintentá.", "error"))
      return
    }
    // El checklist pedido al cargar se organiza recién después de confirmar zona y ocasiones.
    if (s.checklist) {
      setOrganize(s.id)
      if (ver) router.push(base)
      toast("Indicación guardada. Confirmá cómo organizarla como checklist.", "info")
      return
    }
    toast(s.action === "create" ? "Indicación guardada" : s.action === "archive" ? "Indicación sacada" : "Cambio guardado")
  }
  const editorView = editor && (
    <>
      <PageHead
        title={editor.action === "create" ? (kind === "medication" ? "Nuevo medicamento" : "Nueva indicación") : `${actionLabels[editor.action]}`}
        sub={editor.action === "create" ? "Completá y después revisá antes de guardar" : editor.record ? titleOf(editor.record) : undefined}
        back={{ href: ver ? `${base}?ver=${ver}` : base, label: ver ? "Detalle" : label }}
      />
      <InstructionEditor
        key={`${editor.record?.id ?? "new"}:${editor.action}`}
        target={editor}
        patient={patient}
        enabled={enabled}
        professionals={opcionesMedicos(doctors, professionalsOf(state.records))}
        circleDoctors={medicos.items ? doctors : null}
        otherNote={kind === "medication" ? String(noteOf(editor.record?.id, rol === "paciente" ? "cuidador" : "paciente")?.data.texto ?? "") || null : null}
        onDenied={onDenied}
        onCancel={() => setEditor(null)}
        onSaved={(s) => void saved(s)}
      />
    </>
  )
  return (
    <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
      <ScreenBody>
        {editorView ||
          (ver ? (
            <Detail id={ver} kind={kind} patient={patient} state={state} notas={notas} doctors={doctors} enabled={enabled} onDenied={onDenied} onEdit={setEditor} back={base} />
          ) : intake ? (
            <>
              <PageHead title="Cargar desde foto, voz o texto" sub={`Para ${patient.name} · ${lugarDe(patient)}`} back={{ href: base, label }} />
              <CareAssistanceSimulation />
              <Card>
                <CareInstructionIntake patient={patient} enabled={enabled} onDenied={onDenied} onSaved={() => void state.reload()} onClose={() => setIntake(false)} />
              </Card>
            </>
          ) : (
            <>
              <PageHead
                title={label}
                sub={patient.name}
                back={hubBack(patient)}
                actions={
                  <>
                    <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => setEditor({ kind, action: "create" })}>
                      <Plus className="h-5 w-5" aria-hidden="true" />
                      {kind === "medication" ? "Agregar medicamento" : "Agregar indicación"}
                    </button>
                    <button type="button" className="cuidado-btn-outline" disabled={!enabled} onClick={() => setIntake(true)}>
                      <Camera className="h-5 w-5" aria-hidden="true" />
                      Desde foto, voz o texto
                    </button>
                  </>
                }
              />
              {state.error && <ErrorBox onRetry={() => void state.reload()}>{state.error}</ErrorBox>}
              {!state.records && !state.error && <div className="cuidado-skel h-32" aria-hidden="true" />}
              {state.records && all.length > 0 && (
                <fieldset>
                  <legend className="cuidado-label">Mostrar</legend>
                  <div className="flex flex-wrap gap-2">
                    {FILTERS.map(([key, text]) => (
                      <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={`cuidado-chip border ${filter === key ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`}>
                        {filter === key && <Check className="h-4 w-4" aria-hidden="true" />}
                        {text} ({key === "all" ? all.length : count(key)})
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              {state.records && all.length === 0 && <Empty>{kind === "medication" ? "Todavía no hay medicamentos cargados." : "Todavía no hay indicaciones cargadas."} Usá «{kind === "medication" ? "Agregar medicamento" : "Agregar indicación"}» o cargalas desde una foto, un audio o un texto.</Empty>}
              {list.length > 0 && (
                <ul className="grid gap-4 lg:grid-cols-2">
                  {list.map((r) => (
                    <ItemCard key={r.id} record={r} kind={kind} follow={follow} notas={notas} patient={patient} enabled={enabled} onEdit={setEditor} organizing={organize === r.id} onOrganize={() => setOrganize((v) => (v === r.id ? null : r.id))} />
                  ))}
                </ul>
              )}
              <Note>«Del médico» viene de una consulta en Bata Gris. «Cargado por …» es una carga familiar revisada: no es una confirmación médica.</Note>
              {kind === "general" && <Note>Registrar lo de hoy se hace en Inicio o en Hábitos y avisos. Organizar como checklist es organización familiar: no cambia la pauta recibida.</Note>}
              {kind === "medication" && (
                <Link href={`${circleBase(patient)}/integrantes`} className="cuidado-btn-outline w-full sm:w-auto">
                  <Send className="h-5 w-5" aria-hidden="true" />
                  Compartir médicos y medicación con un familiar
                </Link>
              )}
            </>
          ))}
        <CareAssistanceSettings />
      </ScreenBody>
    </CareAssistanceProvider>
  )
}
