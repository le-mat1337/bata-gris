"use client"
import { useOptimistic, useState, useTransition } from "react"
import Link from "next/link"
import { ArrowLeft, Check, ChevronDown, FileText, History } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet"
import { documentLabel, contactOwnerLabel } from "@/lib/patients/presentation"
import type { PatientDetails } from "@/lib/patients/details"
import { initials } from "@/lib/patients/directory"
import { calculateAgeFromBirthDate } from "@/lib/consultations/patient"
import { documentSections, type Source, type SourceReference } from "@/lib/voice/contracts"
import type { BackTarget } from "@/lib/ui-back"

export function patientDate(value: string | null): string {
  if (!value) return "No informado"
  const calendarDate = /^\d{4}-\d{2}-\d{2}$/.test(value)
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: calendarDate ? "UTC" : "America/Argentina/Tucuman",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(calendarDate ? `${value}T12:00:00Z` : value))
}
function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">
        {value || "No informado"}
      </dd>
    </div>
  )
}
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
  const age = patient.birth_date ? calculateAgeFromBirthDate(patient.birth_date) : null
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
          {[age !== null ? `${age} años` : "Edad no informada", documentLabel(patient)].join(" · ")}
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

export function ConsultationPatientCard({
  patient,
  onOpen,
}: {
  patient: PatientDetails
  onOpen: (trigger: HTMLButtonElement) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const age = patient.birth_date ? calculateAgeFromBirthDate(patient.birth_date) : null
  const coverage =
    patient.coverage_status === "without_coverage"
      ? "Sin cobertura"
      : patient.coverage ||
        (patient.coverage_status === "with_coverage" ? "Con cobertura · nombre no informado" : "No informada")
  return (
    <section
      aria-label="Ficha del paciente"
      className="consultation-patient-card rounded-2xl border tone-patient voice-panel shadow-sm"
    >
      <div className="flex items-start gap-3 rounded-t-2xl border-b border-brand-tint bg-brand-soft p-4">
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-brand-tint bg-white text-sm font-semibold text-brand-ink"
        >
          {initials(patient.full_name)}
        </span>
        <div className="min-w-0">
          <h1 className="break-words text-xl font-semibold tracking-tight">{patient.full_name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {age !== null ? `${age} años` : "Edad no informada"}
          </p>
        </div>
      </div>
      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-b-2xl px-4 py-3 text-left text-sm font-medium text-brand-ink hover:bg-brand-soft lg:hidden"
        aria-expanded={expanded}
        aria-controls="consultation-patient-details"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? "Ocultar datos del paciente" : "Ver datos del paciente"}
        <ChevronDown
          aria-hidden="true"
          className={`size-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>
      <div id="consultation-patient-details" className={`p-4 ${expanded ? "block" : "hidden"} lg:block`}>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-4 [&>div:nth-child(n+3)]:col-span-2">
          <Detail label="Documento" value={documentLabel(patient)} />
          <Detail label="Nacimiento" value={patientDate(patient.birth_date)} />
          <Detail label="Cobertura" value={coverage} />
          <Detail
            label="Contacto"
            value={
              patient.no_contact
                ? "Sin contacto disponible"
                : [patient.phone, patient.email].filter(Boolean).join("\n")
            }
          />
          {patient.contact_owner === "responsible" && (
            <Detail label="Responsable" value={contactOwnerLabel(patient)} />
          )}
        </dl>
        <div className="mt-4 border-t pt-4">
          <Button
            tone="patient"
            variant="outline"
            className="w-full"
            onClick={(event) => onOpen(event.currentTarget)}
          >
            <FileText aria-hidden="true" className="mr-2 size-4" />
            Ver / editar ficha
          </Button>
        </div>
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
  return (
    <section className="min-w-0 rounded-2xl border tone-account voice-panel p-4 shadow-sm" aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <History className="size-4 shrink-0 text-tone" />
            {title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {selected.length} de {sources.length} {selected.length === 1 ? "incluido" : "incluidos"}
          </p>
        </div>
        {onEdit && readOnly && (
          <Button tone="patient" variant="outline" size="sm" disabled={disabled} onClick={onEdit}>
            Cambiar antecedentes
          </Button>
        )}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Consultas previas confirmadas. Sus hallazgos y tratamientos corresponden a esas fechas.
      </p>
      {outdated && (
        <div role="status" className="mt-3 rounded-lg border status-warning p-3 text-sm">
          <p>
            Hay una versión confirmada más reciente de los antecedentes seleccionados.
            {readOnly && used
              ? " El análisis actual conserva las versiones utilizadas."
              : " Actualizá la selección antes de preparar el análisis."}
          </p>
          <Button tone="patient" variant="outline" className="mt-3" disabled={disabled} onClick={onRefresh}>
            Actualizar antecedentes
          </Button>
        </div>
      )}
      {!readOnly && sources.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled || selected.length === sources.length}
            onClick={() => changeSelection(sources.map(({ id, revision }) => ({ id, revision })))}
          >
            Incluir todos
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled || !selected.length}
            onClick={() => changeSelection([])}
          >
            Quitar todos
          </Button>
          {pending && (
            <span role="status" className="self-center text-xs text-muted-foreground">
              Guardando selección…
            </span>
          )}
        </div>
      )}
      {!sources.length ? (
        <div className="mt-4 rounded-xl bg-muted/40 p-5 text-sm text-muted-foreground">
          {readOnly ? "Ningún antecedente incluido en el análisis." : "Sin consultas previas confirmadas."}
        </div>
      ) : (
        !selected.length && (
          <p className="mt-4 rounded-lg bg-muted/40 p-3 text-sm">
            Ningún antecedente incluido en el análisis.
          </p>
        )
      )}
      <div className="mt-4 space-y-3">
        {list.slice(0, visible).map((source) => {
          const checked = included(source),
            label = `${patientDate(source.date)} · ${source.document.reason || "Consulta previa"}`
          return (
            <article
              key={`${source.id}:${source.revision}`}
              className={`min-w-0 rounded-xl border p-3 ${checked ? "border-brand bg-brand-soft" : "bg-white"}`}
            >
              <div className="flex items-start gap-3">
                {readOnly ? (
                  <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-tone" />
                ) : (
                  <input
                    type="checkbox"
                    className="mt-1 size-4 shrink-0 accent-primary"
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
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">
                    {patientDate(source.date)} ·{" "}
                    {readOnly && used ? "Versión utilizada" : "Última versión confirmada"} · v
                    {source.revision}
                  </p>
                  <h3 className="mt-1 break-words text-sm font-semibold">
                    {source.document.reason || "Consulta previa"}
                  </h3>
                  <p className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                    {source.document.summary || "Sin resumen registrado"}
                  </p>
                  {!!source.document.diagnoses.length && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {source.document.diagnoses.slice(0, 3).map((d, i) => (
                        <span
                          key={i}
                          className="max-w-full break-words rounded-md border bg-white px-2 py-1 text-xs"
                        >
                          {d.name} ·{" "}
                          {d.status === "provisional"
                            ? "Presuntivo"
                            : d.status === "confirmado"
                              ? "Confirmado"
                              : "Descartado"}
                        </span>
                      ))}
                      {source.document.diagnoses.length > 3 && (
                        <span className="text-xs text-muted-foreground">
                          +{source.document.diagnoses.length - 3} diagnósticos
                        </span>
                      )}
                    </div>
                  )}
                  <Sheet>
                    <SheetTrigger asChild>
                      <Button
                        variant="link"
                        className="mt-2 h-auto px-0 py-1"
                        aria-label={`Ver detalle de ${label}`}
                      >
                        Ver detalle
                      </Button>
                    </SheetTrigger>
                    <SheetContent className="voice-flow tone-account w-full overflow-y-auto border-brand-border sm:max-w-2xl">
                      <SheetHeader>
                        <SheetTitle>{source.document.reason || "Consulta previa"}</SheetTitle>
                        <SheetDescription>
                          {source.doctor?.name ? `${source.doctor.name} · ` : ""}
                          {patientDate(source.date)} · Versión confirmada {source.revision}. Información
                          histórica.
                        </SheetDescription>
                      </SheetHeader>
                      <div className="mt-6 space-y-5">
                        {documentSections(source.document)
                          .filter(([, text]) => text.trim())
                          .map(([heading, text]) => (
                            <section key={heading}>
                              <h3 className="text-sm font-semibold">{heading}</h3>
                              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">
                                {text}
                              </p>
                            </section>
                          ))}
                      </div>
                    </SheetContent>
                  </Sheet>
                </div>
              </div>
            </article>
          )
        })}
      </div>
      {visible < list.length && (
        <Button className="mt-4 w-full" variant="outline" onClick={() => setVisible((v) => v + 5)}>
          Mostrar más · {visible} de {list.length}
        </Button>
      )}
      {editing && (
        <div className="mt-4 space-y-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            {changed
              ? "Selección guardada. Volvé a preparar el documento para aplicar estos antecedentes."
              : "Elegí los antecedentes para volver a preparar el documento."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button tone="analysis" disabled={disabled} onClick={onGenerate}>
              Volver a preparar
            </Button>
            <Button tone="patient" variant="outline" disabled={disabled} onClick={onCancel}>
              Cancelar cambios
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
