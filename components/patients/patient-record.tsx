"use client"
import { useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { ArrowLeft, ArrowRight, Copy, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import { countryName, isCountry } from "@/lib/patients/countries"
import { contactOwnerLabel } from "@/lib/patients/presentation"
import { patientAge } from "@/lib/patients/directory"
import type { PatientDetails } from "@/lib/patients/details"
import { dayInWords, patientDocument } from "@/lib/ui-patient"
import type { BackTarget } from "@/lib/ui-back"
import { ClinicalHistory } from "./clinical-history"
import { PatientAvatar } from "./patient-avatar"
import { PatientDataModal } from "./patient-data-modal"
import { COVERAGE_LABELS, GENDER_LABELS } from "./patient-form"
import { StartPatientConsultation } from "./start-consultation"

function Block({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-meta uppercase tracking-wide text-ink-muted">{title}</h3>
      <dl className="grid grid-cols-[7.5rem_1fr] gap-x-4 gap-y-2 text-body-sm">
        {rows.map(([label, content]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="min-w-0 whitespace-pre-wrap break-words font-medium">{content || "No informado"}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** Ficha del paciente (mockup 06): historial a la izquierda, datos y resúmenes del cuidado a la derecha. */
export function PatientRecordView({ patient: initial, back }: { patient: PatientDetails; back: BackTarget }) {
  const calendar = useDeviceCalendar()
  const [patient, setPatient] = useState(initial)
  const [editing, setEditing] = useState(false)
  const [starting, setStarting] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const day = calendar?.day ?? new Date().toISOString().slice(0, 10)
  const name = patient.full_name || "Paciente sin nombre informado"
  const address = [
    patient.address,
    patient.apartment,
    patient.locality,
    patient.country && (isCountry(patient.country) ? countryName(patient.country) : patient.country),
    patient.postal_code,
  ]
    .filter(Boolean)
    .join(", ")
  const contact = patient.no_contact || (!patient.phone && !patient.email) ? "Sin contacto disponible" : contactOwnerLabel(patient)
  const edit = (event: React.MouseEvent<HTMLElement>) => {
    opener.current = event.currentTarget
    setEditing(true)
  }
  return (
    <div className="mx-auto max-w-page space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      {editing && (
        <PatientDataModal
          id={patient.id}
          mode="edit"
          day={day}
          onClose={() => setEditing(false)}
          onSaved={(p) => setPatient((current) => ({ ...current, ...p }))}
          returnFocus={() => opener.current?.focus()}
        />
      )}
      <header className="space-y-3">
        <Link href={back.href} className="inline-flex min-h-11 items-center gap-2 text-body-sm font-semibold text-brand-ink hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {back.label}
        </Link>
        <div className="flex flex-wrap items-center gap-4">
          <PatientAvatar name={patient.full_name} size="lg" />
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="break-words text-title-sm sm:text-title">{name}</h1>
            <p className="text-body tabular-nums text-ink-muted" suppressHydrationWarning>
              {patientAge(patient, day)} · {patientDocument(patient)}
            </p>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button variant="outline" className="flex-1 sm:flex-none" disabled={starting} onClick={edit}>
              <Pencil aria-hidden="true" />
              Editar datos
            </Button>
            <StartPatientConsultation patientId={patient.id} className="flex-1 sm:flex-none" onPendingChange={setStarting} />
          </div>
        </div>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <ClinicalHistory patientId={patient.id} timeZone={calendar?.timeZone} />
        </div>
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="datos-titulo" className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <h2 id="datos-titulo" className="text-section">Datos del paciente</h2>
              <Button variant="ghost" tone="brand" className="-mr-3 -mt-2" disabled={starting} onClick={edit}>
                <Pencil aria-hidden="true" />
                Editar<span className="sr-only"> datos del paciente</span>
              </Button>
            </div>
            <Block
              title="Identificación"
              rows={[
                ["Nacimiento", patient.birth_date ? dayInWords(patient.birth_date) : "No informado"],
                ["Género", GENDER_LABELS[(patient.gender as keyof typeof GENDER_LABELS) || "unknown"]],
                ["Nacionalidad", patient.nationalities?.length ? patient.nationalities.map(countryName).join(", ") : patient.nationality],
              ]}
            />
            <Block
              title="Contacto"
              rows={[
                ["Con quién", contact === "Paciente" ? "Con el paciente" : contact],
                ["Teléfono", patient.phone && <span className="tabular-nums">{patient.phone}</span>],
                ["Email", patient.email && <span className="break-all">{patient.email}</span>],
                ["Domicilio", address],
              ]}
            />
            <Block
              title="Cobertura"
              rows={[
                ["Situación", COVERAGE_LABELS[(patient.coverage_status as keyof typeof COVERAGE_LABELS) || "unknown"] || "No informada"],
                ...(patient.coverage_status === "with_coverage"
                  ? ([["Obra social", patient.coverage || "Nombre no informado"]] as [string, ReactNode][])
                  : []),
              ]}
            />
            {patient.complementary_studies && (
              <Block title="Información complementaria" rows={[["Estudios", patient.complementary_studies]]} />
            )}
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-meta text-ink-muted">
              <span>Identificador de la ficha</span>
              <Button
                variant="ghost"
                className="min-h-11 px-3 text-meta"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(patient.id)
                    toast.success("Identificador copiado.")
                  } catch {
                    toast.error("No se pudo copiar el identificador.")
                  }
                }}
              >
                <Copy aria-hidden="true" />
                Copiar<span className="sr-only"> identificador de la ficha</span>
              </Button>
            </div>
          </section>
          <section aria-labelledby="cuidado-titulo" className="space-y-2 rounded-card border border-line bg-surface p-5 shadow-card">
            <h2 id="cuidado-titulo" className="text-section">Resúmenes del cuidado</h2>
            <p className="text-body-sm text-ink-muted">
              Los prepara el paciente o su familia desde el portal de cuidado. Leerlos no modifica las consultas.
            </p>
            <Link
              href={`/patients/${patient.id}/care-summaries`}
              className="inline-flex min-h-11 items-center gap-1.5 text-body-sm font-semibold text-brand-ink hover:underline"
            >
              Ver resúmenes del cuidado
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </section>
        </div>
      </div>
    </div>
  )
}
