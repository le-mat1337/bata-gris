"use client"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import {
  instructionListSchema,
  instructionDetailSchema,
  regimen,
  type CareInstruction,
  type InstructionDetail,
  type InstructionRevision,
} from "@/lib/care/instructions"
import { deliveryLabels } from "@/lib/care/deliveries"
import { CareDeliveries } from "./deliveries-panel"
import { ProfessionalNote } from "./professional-source"
import { CareFollowUp } from "./follow-up-panel"
import { InstructionEditor, type EditorTarget } from "./instruction-editor"
import { CareInstructionIntake } from "./instruction-intake"
import { CareMessageAudio } from "./care-reader"
import { CareProvenance } from "./provenance"
import {
  actionLabels,
  calendar,
  InstructionSummary,
  instructionTitle,
  stateLabels,
  timestamp,
} from "./instruction-summary"

export function CareInstructions({
  patient,
  enabled,
  onDenied,
}: {
  patient: CarePatientSummary
  enabled: boolean
  onDenied: () => void
}) {
  const [records, setRecords] = useState<CareInstruction[] | null>(null),
    [error, setError] = useState("")
  const [loading, setLoading] = useState(false),
    [notice, setNotice] = useState("")
  const [editor, setEditor] = useState<EditorTarget | null>(null),
    [detail, setDetail] = useState<InstructionDetail | null>(null)
  const [intake,setIntake] = useState(false)
  const [detailError, setDetailError] = useState(""),
    [opening, setOpening] = useState<string | null>(null)
  const [archived, setArchived] = useState(false),
    [open, setOpen] = useState({ medication: false, general: false })
  const allowed = useRef(enabled),
    alive = useRef(true),
    sequence = useRef(0),
    detailSequence = useRef(0)
  const title = useRef<HTMLHeadingElement>(null),
    detailTitle = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    allowed.current = enabled
  }, [enabled])
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null)
  const base = `/api/care/circles/${patient.circleId}/instructions`
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const readList = useCallback(async () => {
    if (!allowed.current) return
    const seq = ++sequence.current
    setLoading(true)
    setError("")
    try {
      const res = await fetch(base, {
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      })
      if (!alive.current || seq !== sequence.current) return
      if (res.status === 401 || res.status === 404) {
        onDenied()
        return
      }
      if (!res.ok) throw Error()
      const data = instructionListSchema.parse(await res.json())
      if (alive.current && seq === sequence.current) setRecords(data.instructions)
    } catch {
      if (alive.current && seq === sequence.current) {
        setRecords(null)
        setError(
          "No pudimos cargar las indicaciones. Reintentá; esto no significa que no haya registros.",
        )
      }
    } finally {
      if (alive.current && seq === sequence.current) setLoading(false)
    }
  }, [base, onDenied])
  useEffect(() => {
    const timer = setTimeout(() => void readList(), 0)
    return () => clearTimeout(timer)
  }, [readList])
  async function readDetail(instructionId: string) {
    if (!allowed.current) return
    setOpener(null)
    setDetail(null)
    setDetailError("")
    setOpening(instructionId)
    const seq = ++detailSequence.current
    try {
      const res = await fetch(`${base}/${instructionId}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      })
      if (!alive.current || seq !== detailSequence.current) return
      if (res.status === 401 || res.status === 404) {
        onDenied()
        return
      }
      if (!res.ok) throw Error()
      const data = instructionDetailSchema.parse(await res.json())
      if (alive.current && seq === detailSequence.current) {
        setDetail(data)
        setTimeout(() => detailTitle.current?.focus(), 0)
      }
    } catch {
      if (alive.current && seq === detailSequence.current)
        setDetailError("No pudimos cargar el detalle. Volvé a abrirlo para reintentar.")
    } finally {
      if (alive.current && seq === detailSequence.current) setOpening(null)
    }
  }
  async function download(revision: InstructionRevision) {
    if (!allowed.current || !revision.attachment) return
    setDetailError("")
    try {
      const res = await fetch(`${base}/attachments/${revision.attachment.id}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      })
      if (!alive.current) return
      if (res.status === 401 || res.status === 404) {
        onDenied()
        return
      }
      if (!res.ok) throw Error()
      const blob = await res.blob()
      if (!allowed.current || !alive.current) return
      const url = URL.createObjectURL(blob),
        link = document.createElement("a")
      link.href = url
      link.download = revision.attachment.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      if (alive.current)
        setDetailError("No pudimos descargar el respaldo. Reintentá cuando tengas conexión.")
    }
  }
  function edit(target: EditorTarget, button: HTMLButtonElement) {
    setOpener(button)
    setEditor(target)
    setDetail(null)
    setNotice("")
  }
  function closeEditor() {
    setEditor(null)
    setTimeout(() => (opener?.isConnected ? opener.focus() : title.current?.focus()), 0)
  }
  function attachment(revision: InstructionRevision) {
    return revision.attachment ? (
      <button
        className="care-small-button"
        disabled={!enabled}
        onClick={() => void download(revision)}
      >
        📎 Descargar {revision.attachment.name}
      </button>
    ) : (
      <p className="care-note">Sin respaldo adjunto</p>
    )
  }
  const filtered = records?.filter((r) => (r.current.state === "archived") === archived)
  return (
    <section className="care-instructions" aria-label="Indicaciones y tratamiento">
      <CareDeliveries patient={patient} enabled={enabled} onDenied={onDenied} onIncorporated={()=>void readList()} />
      <CareFollowUp patient={patient} enabled={enabled} onDenied={onDenied} instructions={records ?? []} />
      <h2 ref={title} tabIndex={-1} className="care-label">
        Indicaciones y tratamiento
      </h2>
      <p className="care-note">
        Cargá lo que recibiste del profesional y revisalo antes de guardar. Lo comparten los
        integrantes autorizados de este cuidado.
      </p>
      <CareMessageAudio text={notice || error}/>
      {!editor && !intake && <button type="button" className="care-btn care-btn-secondary" disabled={!enabled} onClick={()=>setIntake(true)}>+ Incorporar por foto, voz o texto</button>}
      {intake && <CareInstructionIntake patient={patient} enabled={enabled} onDenied={onDenied} onSaved={()=>void readList()} onClose={()=>setIntake(false)}/>}
      {notice && (
        <p className="care-alert care-enabled" role="status">
          {notice}
        </p>
      )}
      {editor && (
        <InstructionEditor
          key={`${editor.record?.id ?? "new"}:${editor.kind}:${editor.action}`}
          target={editor}
          patient={patient}
          enabled={enabled}
          onDenied={onDenied}
          onCancel={closeEditor}
          onSaved={() => {
            closeEditor()
            setNotice("Guardado confirmado. La revisión quedó registrada.")
            void readList()
          }}
        />
      )}
      {!editor && !intake && (
        <>
          <div className="care-record-tools">
            <label>
              <input
                type="checkbox"
                checked={archived}
                onChange={(e) => {
                  setArchived(e.target.checked)
                  setDetail(null)
                }}
              />{" "}
              Ver archivados
            </label>
            <button
              className="care-small-button"
              disabled={loading || !enabled}
              onClick={() => void readList()}
            >
              Actualizar listado
            </button>
          </div>
          {loading && (
            <p className="care-note" role="status">
              Cargando indicaciones…
            </p>
          )}
          {error && (
            <div role="alert" className="care-alert">
              {error}
              <button
                className="care-btn care-btn-secondary"
                disabled={!enabled}
                onClick={() => void readList()}
              >
                Reintentar carga
              </button>
            </div>
          )}
          {records &&
            ["medication", "general"].map((value) => {
              const kind = value as "medication" | "general",
                list = filtered!.filter((r) => r.current.content.kind === kind)
              const med = kind === "medication",
                label = med ? "Medicación 💊" : "Indicaciones generales 📋"
              return (
                <section
                  className="care-accordion"
                  key={kind}
                  id={med ? "acc-medicacion" : "acc-indicaciones"}
                >
                  <div className="care-accordion-head">
                    <h3>
                      <button
                        aria-expanded={open[kind]}
                        aria-controls={`care-list-${kind}`}
                        onClick={() => setOpen((o) => ({ ...o, [kind]: !o[kind] }))}
                      >
                        {label} <span className="care-count">{list.length}</span>
                        <span aria-hidden="true">{open[kind] ? "▴" : "▾"}</span>
                      </button>
                    </h3>
                    {med && !archived && (
                      <button
                        className="care-small-button"
                        disabled={!enabled}
                        onClick={(e) => {
                          setOpen((o) => ({ ...o, medication: true }))
                          edit({ kind, action: "create" }, e.currentTarget)
                        }}
                      >
                        + agregar medicamento
                      </button>
                    )}
                  </div>
                  <div id={`care-list-${kind}`} hidden={!open[kind]}>
                    {list.length === 0 && (
                      <p className="care-empty">
                        {archived
                          ? "No hay registros archivados."
                          : med
                            ? "No hay medicamentos cargados todavía · usá + agregar"
                            : "Sin indicaciones cargadas · usá + agregar"}
                      </p>
                    )}
                    <div id={med ? "med-lista" : "indicaciones-lista"}>
                      {list.map((record) => (
                        <article
                          key={record.id}
                          className={`care-card care-instruction-card ${med ? "" : "care-general-card"}`}
                          data-state={record.current.state}
                        >
                          <div className="care-instruction-card-head">
                            <span className="care-instruction-icon" aria-hidden="true">
                              {record.current.state === "suspended" ? "⏸" : med ? "💊" : "📋"}
                            </span>
                            <div>
                              <h4>{record.current.professionalSource ? deliveryLabels[record.current.professionalSource.field] : instructionTitle(record.current.content)}</h4>
                              <p className="care-regimen care-literal">
                                {regimen(record.current.content)}
                              </p>
                              <p className="care-note">
                                {stateLabels[record.current.state]} · {record.origin === "professional_delivery" ? "Procedencia profesional verificada" : "Carga familiar revisada"}
                              </p>
                              <p className="care-note">
                                {record.origin === "professional_delivery" ? "Publicó" : "Profesional declarado"}:{" "}
                                {record.current.content.professional || "No informado"}
                              </p>
                              <p className="care-note">
                                Fuente: {record.current.content.source || "No informada"} · Fecha:{" "}
                                {calendar(record.current.content.indicationDate)}
                              </p>
                              <p className="care-note">
                                Revisó {record.current.reviewer.name} · v{record.current.version}
                              </p>
                            </div>
                          </div>
                          {record.deliveryStatus && record.deliveryStatus.state !== "available" && <p className="care-alert">Fuente {record.deliveryStatus.state === "withdrawn" ? "retirada" : "reemplazada"}. Automatización detenida; no indica suspender el tratamiento. Revisá las entregas.</p>}
                          {record.current.content.note && (
                            <div className="care-med-note">
                              <small>Nota compartida · {record.current.noteAuthor?.name}</small>
                              <p className="care-literal">{record.current.content.note}</p>
                            </div>
                          )}
                          <div className="care-card-actions">
                            <button
                              className="care-small-button"
                              disabled={!enabled || opening === record.id}
                              onClick={() => {
                                // eslint-disable-next-line react-hooks/refs -- Runs only on click; record.current is a versioned DTO, not a React ref.
                                void readDetail(record.id)
                              }}
                            >
                              Ver detalle e historia
                            </button>
                            {record.current.state !== "archived" && (
                              <>
                                {record.origin === "manual_family" && <button className="care-small-button" onClick={(e) => edit({ kind, record, action: "correct" }, e.currentTarget)}>Corregir</button>}
                                <button
                                  className="care-small-button care-state-button"
                                  onClick={(e) =>
                                    edit(
                                      {
                                        kind,
                                        record,
                                        action:
                                          record.current.state === "active" ? "suspend" : "resume",
                                      },
                                      e.currentTarget,
                                    )
                                  }
                                >
                                  {record.current.state === "active"
                                    ? "Registrar suspensión"
                                    : "Registrar reanudación"}
                                </button>
                                <button
                                  className="care-small-button"
                                  onClick={(e) =>
                                    edit({ kind, record, action: "archive" }, e.currentTarget)
                                  }
                                >
                                  Archivar
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                    {!med && !archived && (
                      <button
                        className="care-btn care-btn-secondary"
                        disabled={!enabled}
                        onClick={(e) => edit({ kind, action: "create" }, e.currentTarget)}
                      >
                        + agregar indicación
                      </button>
                    )}
                  </div>
                </section>
              )
            })}
          {opening && (
            <p role="status" className="care-note">
              Cargando detalle…
            </p>
          )}
          {detailError && (
            <p role="alert" className="care-alert">
              {detailError}
            </p>
          )}
          {detail && (
            <section className="care-card care-instruction-detail" aria-label="Detalle e historia">
              <h3 ref={detailTitle} tabIndex={-1}>
                Detalle e historia
              </h3>
              <p className="care-note">
                {stateLabels[detail.current.state]} · {detail.origin === "professional_delivery" ? "Original profesional protegido. Notas, organización y resultados son aportes del círculo." : "Carga familiar de paciente/cuidador. Sin validación médica dentro de BataGris."}
              </p>
              <InstructionSummary content={detail.current.content} revision={detail.current} />
              {detail.origin === "professional_delivery" ? <ProfessionalNote key={`${detail.id}:${detail.current.version}`} circleId={patient.circleId} instructionId={detail.id} revision={detail.current} enabled={enabled} onDenied={onDenied} onSaved={()=>{void readDetail(detail.id);void readList()}}/> : <CareProvenance target="instruction" id={detail.id}/>}
              {attachment(detail.current)}
              <p className="care-note">
                Creó {detail.creator.name} · {timestamp(detail.creator.at)}. Revisó{" "}
                {detail.current.reviewer.name} · {timestamp(detail.current.reviewer.at)} · versión{" "}
                {detail.current.version}.
              </p>
              <h4>Historia de revisiones</h4>
              {detail.revisions.map((r) => (
                <details key={r.version} className="care-history">
                  <summary>
                    Versión {r.version} · {actionLabels[r.action]} · {r.reviewer.name} ·{" "}
                    {timestamp(r.reviewer.at)}
                  </summary>
                  <p className="care-note">{stateLabels[r.state]}</p>
                  {r.reason && <p className="care-literal">Cambio informado: {r.reason}</p>}
                  <InstructionSummary content={r.content} revision={r} />
                  {attachment(r)}
                </details>
              ))}
              <button
                className="care-btn care-btn-secondary"
                onClick={() => {
                  setDetail(null)
                  title.current?.focus()
                }}
              >
                Cerrar detalle
              </button>
            </section>
          )}
        </>
      )}
    </section>
  )
}
