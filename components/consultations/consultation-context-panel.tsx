"use client"
import { useId, useOptimistic, useState, useTransition } from "react"
import Link from "next/link"
import { ArrowLeft, Check, ChevronDown, FileText, History, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StatusTag } from "@/components/ui/status-tag"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { contactOwnerLabel } from "@/lib/patients/presentation"
import type { PatientDetails } from "@/lib/patients/details"
import { calculateAgeFromBirthDate } from "@/lib/consultations/patient"
import { documentSections, type Source, type SourceReference } from "@/lib/voice/contracts"
import { dayInWords, patientDocument } from "@/lib/ui-patient"
import type { BackTarget } from "@/lib/ui-back"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import { cn } from "@/lib/utils"

/** Fecha de una consulta previa en palabras, en la zona del hospital («22 de octubre de 2026»). */
export function sourceDate(value: string | null): string {
  if (!value) return "Fecha no informada"
  const calendarDate = /^\d{4}-\d{2}-\d{2}$/.test(value)
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: calendarDate ? "UTC" : "America/Argentina/Tucuman",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(calendarDate ? `${value}T12:00:00Z` : value))
}
const ageText = (patient: PatientDetails) => {
  const age = patient.birth_date ? calculateAgeFromBirthDate(patient.birth_date) : null
  return age !== null ? `${age} años` : "Edad no informada"
}
const statusLabel = (status: string) => (status === "provisional" ? "Presuntivo" : status === "confirmado" ? "Confirmado" : "Descartado")

// Móvil: identidad fija arriba durante toda la consulta (mockup 01, C-03). El shell oculta su encabezado.
export function ConsultationContextBar({
  patient,
  back,
  onOpen,
}: {
  patient: PatientDetails
  back: BackTarget
  onOpen: (trigger: HTMLButtonElement) => void
}) {
  return (
    <div className="consultation-bar sticky top-0 z-30 flex min-h-14 items-center gap-2 border-b border-line bg-surface px-2 pt-[env(safe-area-inset-top)] lg:hidden">
      <Link
        href={back.href}
        aria-label={`Volver a ${back.label}`}
        className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink hover:bg-surface-muted"
      >
        <ArrowLeft aria-hidden="true" className="size-5" />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="truncate text-body font-semibold">{patient.full_name}</p>
        <p className="truncate text-meta text-ink-muted [font-variant-numeric:tabular-nums]">
          {ageText(patient)} · {patientDocument(patient)}
        </p>
      </div>
      <Button
        variant="secondary"
        tone="brand"
        className="shrink-0 px-3 text-body-sm font-semibold"
        onClick={(event) => onOpen(event.currentTarget)}
      >
        Ficha
      </Button>
    </div>
  )
}

/** Ficha siempre visible en escritorio (C-03); en móvil la reemplaza la barra de contexto. */
export function ConsultationPatientCard({
  patient,
  onOpen,
}: {
  patient: PatientDetails
  onOpen: (trigger: HTMLButtonElement) => void
}) {
  const coverage =
    patient.coverage_status === "without_coverage"
      ? "Sin cobertura"
      : patient.coverage ||
        (patient.coverage_status === "with_coverage" ? "Con cobertura · nombre no informado" : "No informada")
  const contact = patient.no_contact
    ? "Sin contacto disponible"
    : [patient.phone, patient.email].filter(Boolean).join("\n") || "Sin contacto registrado"
  const rows: [string, string][] = [
    ["Nacimiento", patient.birth_date ? dayInWords(patient.birth_date) : "No informado"],
    ["Cobertura", coverage],
    ["Contacto", contact],
    ...(patient.contact_owner === "responsible" ? ([["Responsable", contactOwnerLabel(patient)]] as [string, string][]) : []),
  ]
  return (
    <section aria-label="Ficha del paciente" className="hidden rounded-card border border-line bg-surface p-4 shadow-card lg:block">
      <div className="flex items-center gap-3">
        <PatientAvatar name={patient.full_name} size="sm" className="size-11" />
        <div className="min-w-0">
          <h2 className="break-words text-block">{patient.full_name}</h2>
          <p className="text-body-sm tabular-nums text-ink-muted">
            {ageText(patient)} · {patientDocument(patient)}
          </p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-2 text-body-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="min-w-0 whitespace-pre-wrap break-words font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 border-t border-line pt-2">
        <Button variant="ghost" tone="brand" className="-ml-3" onClick={(event) => onOpen(event.currentTarget)}>
          <FileText aria-hidden="true" />
          Ver o editar datos
        </Button>
      </div>
    </section>
  )
}

export function ConsultationSources({
  sources,
  selected: savedSelection,
  disabled: externallyDisabled,
  readOnly,
  used,
  onSelect,
  onEdit,
  editing,
  changed,
  onCancel,
  onGenerate,
  outdated,
  onRefresh,
}: {
  sources: Source[]
  selected: SourceReference[]
  disabled: boolean
  readOnly: boolean
  used: boolean
  onSelect: (selected: SourceReference[]) => Promise<boolean>
  onEdit?: () => void
  editing?: boolean
  changed?: boolean
  onCancel?: () => void
  onGenerate?: () => void
  outdated?: boolean
  onRefresh?: () => void
}) {
  const bodyId = useId()
  const [open, setOpen] = useState(false)
  const [visible, setVisible] = useState(5)
  const [selected, setOptimisticSelection] = useOptimistic(
    savedSelection,
    (_previous, next: SourceReference[]) => next,
  )
  const [pending, startTransition] = useTransition()
  const disabled = externallyDisabled || pending
  const changeSelection = (next: SourceReference[]) =>
    startTransition(async () => {
      const latest = next.map((ref) => {
        const source = sources.find((s) => s.id === ref.id)
        return source ? { id: source.id, revision: source.revision } : ref
      })
      setOptimisticSelection(latest)
      await onSelect(latest)
    })
  const included = (source: Source) =>
    selected.some((s) => s.id === source.id && (!readOnly || s.revision === source.revision))
  const list = readOnly ? sources.filter(included) : sources
  const title = used && readOnly ? "Antecedentes utilizados" : "Antecedentes para esta consulta"
  const count = `${selected.length} de ${sources.length} ${readOnly && used ? (selected.length === 1 ? "usado" : "usados") : selected.length === 1 ? "incluido" : "incluidos"}`
  return (
    <section className="min-w-0 rounded-card border border-line bg-surface shadow-card" aria-label={title}>
      <button
        type="button"
        className="flex min-h-12 w-full items-center gap-2 rounded-card px-4 text-left text-body-sm font-semibold lg:hidden"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen(!open)}
      >
        <History aria-hidden="true" className="size-4 shrink-0 text-brand-ink" />
        <span className="flex-1">Antecedentes · {count}</span>
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-ink-muted transition-transform", open && "rotate-180")} />
      </button>
      <div id={bodyId} className={cn("space-y-3 p-4 pt-0 lg:block lg:pt-4", open ? "block" : "hidden")}>
        <div className="hidden items-start justify-between gap-2 lg:flex">
          <div>
            <h2 className="text-block">Antecedentes</h2>
            <p className="text-body-sm text-ink-muted">{count}</p>
          </div>
        </div>
        <p className="text-body-sm text-ink-muted">
          Consultas confirmadas de este paciente; sus datos corresponden a esas fechas.{" "}
          {readOnly && used ? "Estos se usaron en esta preparación." : !readOnly ? "Todas se incluyen; quitá las que no correspondan." : ""}
        </p>
        {(onEdit && readOnly) || (!readOnly && sources.length > 0) ? (
          <div className="flex flex-wrap items-center gap-1">
            {onEdit && readOnly && (
              <Button variant="ghost" tone="brand" className="-ml-3" disabled={disabled} onClick={onEdit}>
                Cambiar antecedentes
              </Button>
            )}
            {!readOnly && sources.length > 0 && (
              <>
                <Button
                  variant="ghost"
                  tone="brand"
                  className="-ml-3"
                  disabled={disabled || selected.length === sources.length}
                  onClick={() => changeSelection(sources.map(({ id, revision }) => ({ id, revision })))}
                >
                  Incluir todos
                </Button>
                <Button variant="ghost" tone="brand" disabled={disabled || !selected.length} onClick={() => changeSelection([])}>
                  Quitar todos
                </Button>
              </>
            )}
            {pending && (
              <span role="status" className="text-meta text-ink-muted">
                Guardando selección…
              </span>
            )}
          </div>
        ) : null}
        {outdated && (
          <div role="status" className="space-y-3 rounded-control border border-caution-border bg-caution-soft p-3 text-body-sm">
            <p>
              Hay una versión confirmada más nueva de los antecedentes elegidos.
              {readOnly && used
                ? " La preparación actual conserva las versiones que usó."
                : " Actualizá la selección antes de preparar el documento."}
            </p>
            <Button variant="outline" className="w-full" disabled={disabled} onClick={onRefresh}>
              <RefreshCw aria-hidden="true" />
              Actualizar antecedentes
            </Button>
          </div>
        )}
        {!sources.length ? (
          <p className="rounded-control bg-surface-muted p-3 text-body-sm text-ink-muted">
            {readOnly ? "Ningún antecedente incluido en el análisis." : "Sin consultas previas confirmadas."}
          </p>
        ) : (
          !selected.length && (
            <p className="rounded-control bg-surface-muted p-3 text-body-sm">Ningún antecedente incluido en el análisis.</p>
          )
        )}
        <ul className="space-y-2">
          {list.slice(0, visible).map((source) => {
            const checked = included(source),
              reason = source.document.reason || "Consulta previa",
              label = `${sourceDate(source.date)} · ${reason}`
            return (
              <li
                key={`${source.id}:${source.revision}`}
                className={cn("flex min-w-0 gap-3 rounded-control border p-3", checked && !readOnly ? "border-brand-border bg-brand-soft" : "border-line")}
              >
                {readOnly ? (
                  <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ok" />
                ) : (
                  <input
                    type="checkbox"
                    className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
                    aria-label={`Incluir ${label}`}
                    checked={checked}
                    disabled={disabled}
                    onChange={() =>
                      changeSelection(
                        checked
                          ? selected.filter((s) => s.id !== source.id)
                          : [...selected, { id: source.id, revision: source.revision }],
                      )
                    }
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-meta text-ink-muted">
                    {sourceDate(source.date)} · {readOnly && used ? "versión utilizada" : "última versión"} {source.revision}
                    {source.doctor?.name ? ` · ${source.doctor.name}` : ""}
                  </p>
                  <h3 className="break-words text-body-sm font-semibold">{reason}</h3>
                  <p className="line-clamp-2 whitespace-pre-wrap break-words text-body-sm text-ink-muted">
                    {source.document.summary || "Sin resumen registrado"}
                  </p>
                  {!!source.document.diagnoses.length && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {source.document.diagnoses.slice(0, 3).map((d, i) => (
                        <StatusTag key={i} tone="neutral" className="max-w-full whitespace-normal">
                          {d.name} · {statusLabel(d.status)}
                        </StatusTag>
                      ))}
                      {source.document.diagnoses.length > 3 && (
                        <span className="text-meta text-ink-muted">+{source.document.diagnoses.length - 3} diagnósticos</span>
                      )}
                    </div>
                  )}
                  <Sheet>
                    <SheetTrigger asChild>
                      <Button variant="ghost" tone="brand" className="-ml-3" aria-label={`Ver detalle de ${label}`}>
                        Ver detalle
                      </Button>
                    </SheetTrigger>
                    <SheetContent
                      overlayClassName="bg-[#1e293b66]"
                      className="flex w-full flex-col gap-0 overflow-y-auto border-line bg-surface p-0 sm:max-w-2xl"
                    >
                      <SheetHeader className="space-y-1 border-b border-line px-5 py-4 pr-14 text-left">
                        <SheetTitle className="text-section">{reason}</SheetTitle>
                        <SheetDescription className="text-body-sm text-ink-muted">
                          {source.doctor?.name ? `${source.doctor.name} · ` : ""}
                          {sourceDate(source.date)} · versión confirmada {source.revision}. Información histórica.
                        </SheetDescription>
                      </SheetHeader>
                      <div className="space-y-5 px-5 py-5">
                        {documentSections(source.document)
                          .filter(([, text]) => text.trim())
                          .map(([heading, text]) => (
                            <section key={heading} className="space-y-1">
                              <h3 className="text-body-sm font-semibold text-ink-muted">{heading}</h3>
                              <p className="whitespace-pre-wrap break-words text-body">{text}</p>
                            </section>
                          ))}
                      </div>
                    </SheetContent>
                  </Sheet>
                </div>
              </li>
            )
          })}
        </ul>
        {visible < list.length && (
          <Button className="w-full" variant="outline" onClick={() => setVisible((v) => v + 5)}>
            Mostrar más · {visible} de {list.length}
          </Button>
        )}
        {editing && (
          <div className="space-y-3 rounded-control border border-caution-border bg-caution-soft p-3 text-body-sm">
            <p className="font-semibold">{changed ? "Cambiaste los antecedentes" : "Elegí los antecedentes"}</p>
            <p>
              {changed
                ? "Para usarlos, volvé a preparar el documento. Mientras tanto no se puede finalizar."
                : "Elegí los antecedentes para volver a preparar el documento."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={disabled} onClick={onGenerate}>
                <RefreshCw aria-hidden="true" />
                Volver a preparar
              </Button>
              <Button variant="outline" disabled={disabled} onClick={onCancel}>
                Cancelar cambios
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
