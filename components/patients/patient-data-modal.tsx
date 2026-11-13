"use client"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { confirmAction } from "@/components/ui/confirm-dialog"
import { countryName, isCountry } from "@/lib/patients/countries"
import { maxCharsKey, registrationPayload, type Registration } from "@/lib/patients/registration"
import { detailsInput, validateDetails, type PatientDetails } from "@/lib/patients/details"
import { contactOwnerLabel } from "@/lib/patients/presentation"
import type { PatientText } from "@/lib/patients/text"
import { patientAge } from "@/lib/patients/directory"
import { dayInWords, patientDocument } from "@/lib/ui-patient"
import { useWorkProtection } from "@/components/consultations/work-protection"
import { PatientAvatar } from "./patient-avatar"
import {
  ErrorSummary,
  isCoverageStatus,
  isGender,
  PatientDialog,
  PatientFields,
  SectionNav,
} from "./patient-form"
import { usePatientText } from "./use-patient-text"

/** Aviso al editar según desde dónde se abre: la ficha o una consulta. */
type EditContext = "ficha" | "consulta"

function DataBlock({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  const t = useTranslations("patients.shared")
  return (
    <section className="space-y-2">
      <h3 className="text-meta uppercase tracking-wide text-ink-muted">{title}</h3>
      <dl className="grid gap-x-6 gap-y-2 text-body-sm sm:grid-cols-[10rem_1fr]">
        {rows.map(([label, content]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="min-w-0 whitespace-pre-wrap break-words font-medium">{content || t("notRecorded")}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Filas de lectura de la ficha administrativa; las usan el diálogo y la ficha del paciente. */
/** Domicilio en una línea; un país histórico en texto libre se muestra como se guardó. */
export function addressLine(p: PatientDetails, locale: PatientText["locale"]) {
  return [p.address, p.apartment, p.locality, p.country && (isCountry(p.country) ? countryName(p.country, locale) : p.country), p.postal_code]
    .filter(Boolean)
    .join(", ")
}
/** «Sin contacto disponible», «Con el paciente» o «Responsable: nombre (vínculo)», según el código guardado. */
export function contactText(p: PatientDetails, t: PatientText["t"]) {
  if (p.no_contact || (!p.phone && !p.email)) return t("contact.none")
  return p.contact_owner === "responsible" ? contactOwnerLabel(p, t) : t("contact.withPatient")
}
/** Filas de lectura de la ficha administrativa del diálogo. */
export function patientDataRows(p: PatientDetails, text: PatientText) {
  const { t, locale } = text
  const coverage =
    p.coverage_status === "with_coverage"
      ? t("coverage.withName", { name: p.coverage || t("coverage.nameNotRecorded") })
      : t(`coverage.status.${isCoverageStatus(p.coverage_status) ? p.coverage_status : "unknown"}`)
  return {
    identity: [
      [t("rows.document"), patientDocument(p, text)],
      [t("rows.birth"), p.birth_date ? dayInWords(p.birth_date, locale) : t("shared.notRecorded")],
      [t("rows.gender"), t(`gender.${isGender(p.gender) ? p.gender : "unknown"}`)],
      [t("rows.nationality"), p.nationalities?.length ? p.nationalities.map((code) => countryName(code, locale)).join(", ") : p.nationality],
    ] as [string, ReactNode][],
    contact: [
      [t("rows.contact"), contactText(p, t)],
      [t("rows.phone"), p.phone && <span className="tabular-nums">{p.phone}</span>],
      [t("rows.email"), p.email && <span className="break-all">{p.email}</span>],
      [t("rows.address"), addressLine(p, locale)],
    ] as [string, ReactNode][],
    coverage: [[t("rows.coverageStatus"), coverage]] as [string, ReactNode][],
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
  context?: EditContext
}) {
  const text = usePatientText()
  const { t } = text
  const common = useTranslations("common.ui")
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
        if (!controller.signal.aborted) setError(t("dataModal.loadFailed"))
      })
    return () => controller.abort()
  }, [id, retry, t])
  function issues() {
    if (!value || !original) return {}
    const found = validateDetails(registrationPayload(value), original)
    if (studies.length > 5000) found.complementaryStudies = maxCharsKey(5000)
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
      !(await confirmAction({
        title: t("dataModal.discardTitle"),
        confirmLabel: t("dataModal.discardConfirm"),
        cancelLabel: t("shared.keepEditing"),
        tone: "danger",
      }))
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
        throw new Error(data.error || t("dataModal.saveFailed"))
      }
      if (data.patient?.id !== id || !Number.isInteger(data.patient.admin_version))
        throw new Error(t("dataModal.saveUnconfirmedVersion"))
      setPatient(data.patient)
      setValue(detailsInput(data.patient))
      setStudies(data.patient.complementary_studies || "")
      setCode("")
      setSubmitted(false)
      onSaved(data.patient)
      toast.success(t("dataModal.saved"))
      if (mode === "edit") onClose()
      else setEditing(false)
    } catch (e) {
      setError(
        e instanceof Error && e.name !== "TypeError" && e.name !== "TimeoutError"
          ? e.message
          : t("dataModal.saveUnconfirmed"),
      )
      requestAnimationFrame(() => body.current?.scrollTo({ top: 0 }))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const name = patient?.full_name || t("shared.nameNotRecorded")
  const rows = patient ? patientDataRows(patient, text) : null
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
                title: t("dataModal.keepSeparateTitle"),
                description: t("dataModal.keepSeparateDescription"),
                confirmLabel: t("dataModal.keepSeparateConfirm"),
              })
            )
              void save(true)
          }}
        >
          {t("shared.confirmSeparate")}
        </Button>
      )}
      {code === "version_conflict" && (
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            if (
              await confirmAction({
                title: t("dataModal.loadSavedTitle"),
                description: t("dataModal.loadSavedDescription"),
                confirmLabel: t("dataModal.loadSaved"),
                tone: "danger",
              })
            ) {
              setCode("")
              setRetry((n) => n + 1)
            }
          }}
        >
          {t("dataModal.loadSaved")}
        </Button>
      )}
    </>
  )
  return (
    <PatientDialog
      wide={editing}
      readOnly={!editing}
      busy={busy}
      title={!patient ? t("shared.patientDetails") : editing ? t("dataModal.editTitle", { name }) : name}
      description={
        editing ? t(`dataModal.editNote.${context}`) : patient ? `${patientAge(patient, day, t)} · ${patientDocument(patient, text)}` : undefined
      }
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
              {common("cancel")}
            </Button>
            <Button type="button" disabled={busy || !dirty || code === "version_conflict"} onClick={() => void save()}>
              {busy ? t("dataModal.saving") : t("dataModal.saveChanges")}
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="outline" onClick={() => void leave()}>
              {common("close")}
            </Button>
            {value && (
              <Button type="button" onClick={() => setEditing(true)}>
                <Pencil aria-hidden="true" />
                {t("shared.editDetails")}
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
              {t("shared.retry")}
            </Button>
          )}
          {(code === "document_match" || code === "version_conflict") && <div className="flex flex-wrap gap-2">{conflictActions}</div>}
        </div>
      )}
      {!value && !error && (
        <div role="status" className="space-y-4">
          <span className="sr-only">{t("dataModal.loadingSr")}</span>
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
            <p className="text-body-sm text-ink-muted">{t("dataModal.administrativeNote")}</p>
          </div>
          <DataBlock title={t("form.sections.identificacion")} rows={rows.identity} />
          <DataBlock title={t("form.sections.contacto")} rows={rows.contact} />
          <DataBlock title={t("form.sections.cobertura")} rows={rows.coverage} />
          {!administrativeOnly && (
            <DataBlock title={t("form.sections.complementaria")} rows={[[t("dataModal.studies"), studies]]} />
          )}
        </div>
      )}
    </PatientDialog>
  )
}
