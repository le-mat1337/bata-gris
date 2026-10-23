"use client"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { confirmAction } from "@/components/ui/confirm-dialog"
import { countryName, isCountry } from "@/lib/patients/countries"
import { registrationPayload, type Registration } from "@/lib/patients/registration"
import { detailsInput, validateDetails, type PatientDetails } from "@/lib/patients/details"
import { contactOwnerLabel } from "@/lib/patients/presentation"
import { patientAge } from "@/lib/patients/directory"
import { dayInWords, patientDocument } from "@/lib/ui-patient"
import { useWorkProtection } from "@/components/consultations/work-protection"
import { PatientAvatar } from "./patient-avatar"
import {
  COVERAGE_LABELS,
  ErrorSummary,
  GENDER_LABELS,
  PatientDialog,
  PatientFields,
  SectionNav,
} from "./patient-form"

const EDIT_NOTE = {
  ficha: "Guardar cambia la ficha administrativa; no cambia el paciente de las consultas existentes.",
  consulta: "Los cambios quedan en la ficha. El borrador de la consulta sigue guardado.",
}

function DataBlock({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  return (
    <section className="space-y-2">
      <h3 className="text-meta uppercase tracking-wide text-ink-muted">{title}</h3>
      <dl className="grid gap-x-6 gap-y-2 text-body-sm sm:grid-cols-[10rem_1fr]">
        {rows.map(([label, content]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="min-w-0 whitespace-pre-wrap break-words font-medium">{content || "No informado"}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Filas de lectura de la ficha administrativa; las usan el diálogo y la ficha del paciente. */
export function patientDataRows(p: PatientDetails) {
  const address = [p.address, p.apartment, p.locality, p.country && (isCountry(p.country) ? countryName(p.country) : p.country), p.postal_code]
    .filter(Boolean)
    .join(", ")
  const coverage =
    p.coverage_status === "with_coverage"
      ? `Con cobertura · ${p.coverage || "nombre no informado"}`
      : COVERAGE_LABELS[(p.coverage_status as keyof typeof COVERAGE_LABELS) || "unknown"] || "No informada"
  return {
    identity: [
      ["Documento", patientDocument(p)],
      ["Nacimiento", p.birth_date ? dayInWords(p.birth_date) : "No informado"],
      ["Género", GENDER_LABELS[(p.gender as keyof typeof GENDER_LABELS) || "unknown"]],
      ["Nacionalidad", p.nationalities?.length ? p.nationalities.map(countryName).join(", ") : p.nationality],
    ] as [string, ReactNode][],
    contact: [
      ["Contacto", p.no_contact || (!p.phone && !p.email) ? "Sin contacto disponible" : contactOwnerLabel(p) === "Paciente" ? "Con el paciente" : contactOwnerLabel(p)],
      ["Teléfono", p.phone && <span className="tabular-nums">{p.phone}</span>],
      ["Email", p.email && <span className="break-all">{p.email}</span>],
      ["Domicilio", address],
    ] as [string, ReactNode][],
    coverage: [["Situación", coverage]] as [string, ReactNode][],
  }
}

/** Datos del paciente en lectura o edición con el formulario único (mockup 07). Una sola capa sobre la página. */
export function PatientDataModal({
  id,
  mode,
  day,
  onClose,
  onSaved,
  returnFocus,
  administrativeOnly = false,
  context = "ficha",
}: {
  administrativeOnly?: boolean
  id: string
  mode: "read" | "edit"
  day: string
  onClose: () => void
  onSaved: (p: PatientDetails) => void
  returnFocus: () => void
  context?: keyof typeof EDIT_NOTE
}) {
  const [patient, setPatient] = useState<PatientDetails | null>(null)
  const [value, setValue] = useState<Registration | null>(null)
  const [studies, setStudies] = useState("")
  const [editing, setEditing] = useState(mode === "edit")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState("")
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const lock = useRef(false)
  const body = useRef<HTMLDivElement>(null)
  const summary = useRef<HTMLDivElement>(null)
  const original = patient ? detailsInput(patient) : null
  const dirty =
    !!value &&
    !!original &&
    (JSON.stringify(value) !== JSON.stringify(original) || studies !== (patient?.complementary_studies || ""))
  useWorkProtection(editing && dirty)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/patients/${id}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw new Error()
        return r.json()
      })
      .then((d) => {
        if (!controller.signal.aborted && d.patient?.id === id) {
          setPatient(d.patient)
          setValue(detailsInput(d.patient))
          setStudies(d.patient.complementary_studies || "")
          setError("")
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("No se pudieron cargar los datos. Reintentá.")
      })
    return () => controller.abort()
  }, [id, retry])
  function issues() {
    if (!value || !original) return {}
    const found = validateDetails(registrationPayload(value), original)
    if (studies.length > 5000) found.complementaryStudies = "Usá hasta 5000 caracteres"
    return found
  }
  function set<K extends keyof Registration>(key: K, next: Registration[K]) {
    setValue((v) => v && { ...v, [key]: next })
    setErrors((e) => ({ ...e, [key]: "" }))
  }
  function validate(key: keyof Registration) {
    const written = value?.[key]
    if (!submitted && !(typeof written === "string" && written.trim())) return
    setErrors((e) => ({ ...e, [key]: issues()[key] || "" }))
  }
  async function leave() {
    if (lock.current) return
    if (
      editing &&
      dirty &&
      !(await confirmAction({ title: "¿Descartar los cambios sin guardar?", confirmLabel: "Descartar cambios", cancelLabel: "Seguir editando", tone: "danger" }))
    )
      return
    if (lock.current) return
    if (editing && mode === "read" && original) {
      setValue(original)
      setStudies(patient?.complementary_studies || "")
      setEditing(false)
      setErrors({})
      setSubmitted(false)
      setError("")
      setCode("")
    } else onClose()
  }
  async function save(confirmDocumentMatch = false) {
    if (lock.current || !value || !patient || !original) return
    const found = issues()
    setErrors(found)
    setSubmitted(true)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => {
        body.current?.scrollTo({ top: 0 })
        summary.current?.focus()
      })
      return
    }
    lock.current = true
    setBusy(true)
    setError("")
    try {
      const r = await fetch(`/api/patients/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registration: registrationPayload(value),
          complementaryStudies: studies,
          version: patient.admin_version,
          confirmDocumentMatch,
        }),
        signal: AbortSignal.timeout(20000),
      })
      const data = await r.json()
      if (!r.ok) {
        setCode(data.code || "")
        if (data.errors) setErrors(Object.fromEntries(Object.entries(data.errors).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)])))
        throw new Error(data.error || "No se pudo guardar. Tus cambios siguen acá; podés reintentar.")
      }
      if (data.patient?.id !== id || !Number.isInteger(data.patient.admin_version))
        throw new Error("No se pudo confirmar el guardado. Reintentá para comprobar la versión.")
      setPatient(data.patient)
      setValue(detailsInput(data.patient))
      setStudies(data.patient.complementary_studies || "")
      setCode("")
      setSubmitted(false)
      onSaved(data.patient)
      toast.success("Datos del paciente guardados.")
      if (mode === "edit") onClose()
      else setEditing(false)
    } catch (e) {
      setError(
        e instanceof Error && e.name !== "TypeError" && e.name !== "TimeoutError"
          ? e.message
          : "No se pudo confirmar el guardado. Tus cambios siguen acá; reintentá.",
      )
      requestAnimationFrame(() => body.current?.scrollTo({ top: 0 }))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const name = patient?.full_name || "Nombre no informado"
  const rows = patient ? patientDataRows(patient) : null
  const conflictActions = (
    <>
      {code === "document_match" && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={async () => {
            if (
              await confirmAction({
                title: "¿Conservar esta ficha separada, sin fusionar historiales?",
                description: "Existe otra ficha con el mismo documento.",
                confirmLabel: "Conservar ficha separada",
              })
            )
              void save(true)
          }}
        >
          Confirmar ficha separada
        </Button>
      )}
      {code === "version_conflict" && (
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            if (
              await confirmAction({
                title: "¿Descartar lo ingresado y cargar la versión guardada?",
                description: "La ficha cambió en otra pestaña.",
                confirmLabel: "Cargar versión guardada",
                tone: "danger",
              })
            ) {
              setCode("")
              setRetry((n) => n + 1)
            }
          }}
        >
          Cargar versión guardada
        </Button>
      )}
    </>
  )
  return (
    <PatientDialog
      wide={editing}
      readOnly={!editing}
      busy={busy}
      title={!patient ? "Datos del paciente" : editing ? `Editar datos de ${name}` : name}
      description={editing ? EDIT_NOTE[context] : patient ? `${patientAge(patient, day)} · ${patientDocument(patient)}` : undefined}
      bodyRef={body}
      onRequestClose={() => void leave()}
      onOpenAutoFocus={(e) => {
        if (!editing) return
        e.preventDefault()
        requestAnimationFrame(() => document.getElementById("edit-firstName")?.focus())
      }}
      onCloseAutoFocus={(e) => {
        e.preventDefault()
        returnFocus()
      }}
      footer={
        value && editing ? (
          <>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void leave()}>
              Cancelar
            </Button>
            <Button type="button" disabled={busy || !dirty || code === "version_conflict"} onClick={() => void save()}>
              {busy ? "Guardando datos…" : "Guardar cambios"}
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="outline" onClick={() => void leave()}>
              Cerrar
            </Button>
            {value && (
              <Button type="button" onClick={() => setEditing(true)}>
                <Pencil aria-hidden="true" />
                Editar datos
              </Button>
            )}
          </>
        )
      }
    >
      {editing && value && <SectionNav prefix="edit" container={body} withComplementary={!administrativeOnly} />}
      {editing && submitted && <ErrorSummary prefix="edit" errors={errors} summaryRef={summary} />}
      {error && (
        <div role="alert" className="mb-5 space-y-3 rounded-control border border-danger-border bg-danger-soft p-4 text-body-sm text-danger-ink">
          <p className="font-medium">{error}</p>
          {!value && (
            <Button type="button" variant="outline" onClick={() => setRetry((n) => n + 1)}>
              Reintentar
            </Button>
          )}
          {(code === "document_match" || code === "version_conflict") && <div className="flex flex-wrap gap-2">{conflictActions}</div>}
        </div>
      )}
      {!value && !error && (
        <div role="status" className="space-y-4">
          <span className="sr-only">Cargando datos del paciente</span>
          <Skeleton className="h-5 w-2/5" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      )}
      {value && patient && editing && (
        <PatientFields
          mode="edit"
          prefix="edit"
          value={value}
          set={set}
          errors={errors}
          today={day}
          disabled={busy}
          validate={validate}
          complementary={administrativeOnly ? undefined : { value: studies, onChange: setStudies, error: errors.complementaryStudies }}
          legacy={{
            fullName: patient.full_name && !patient.first_name ? patient.full_name : null,
            country: patient.country && !isCountry(patient.country) ? patient.country : null,
            nationality: !patient.nationalities?.length ? patient.nationality : null,
          }}
        />
      )}
      {value && patient && rows && !editing && (
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <PatientAvatar name={patient.full_name} />
            <p className="text-body-sm text-ink-muted">Datos administrativos. No se usan en el análisis de la consulta.</p>
          </div>
          <DataBlock title="Identificación" rows={rows.identity} />
          <DataBlock title="Contacto y domicilio" rows={rows.contact} />
          <DataBlock title="Cobertura" rows={rows.coverage} />
          {!administrativeOnly && <DataBlock title="Información complementaria" rows={[["Estudios y otros datos", studies]]} />}
        </div>
      )}
    </PatientDialog>
  )
}
