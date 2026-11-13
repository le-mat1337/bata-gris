"use client"
import { useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { confirmAction } from "@/components/ui/confirm-dialog"
import { quickIdentitySchema, type QuickIdentity } from "@/lib/voice/identity"
import { initialRegistration, type Registration } from "@/lib/patients/registration"
import {
  deviceDay,
  ErrorSummary,
  MatchCheckStatus,
  MatchNotice,
  PatientDialog,
  PatientFields,
  useDocumentMatches,
} from "@/components/patients/patient-form"
import { useWorkProtection } from "./work-protection"

const START: Registration = { ...initialRegistration, documentCountry: "AR" }
// El contrato del alta breve (lib/voice/identity.ts, tramo de pacientes) no siempre indica el campo: se ubica cada
// mensaje junto al control que lo resuelve. Con `path` en el aviso, el mapa deja de hacer falta.
const FIELD_OF: Record<string, string> = {
  "Completá apellido o elegí Sin apellido": "lastName",
  "Fecha de nacimiento inválida": "birthDate",
  "Ingresá documento o fecha de nacimiento": "birthDate",
}
function briefErrors(identity: QuickIdentity, firstNameMessage: string, message: (text: string) => string) {
  const parsed = quickIdentitySchema.safeParse(identity)
  if (parsed.success) return {}
  const errors: Record<string, string> = {}
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? FIELD_OF[issue.message] ?? "firstName")
    errors[key] ||= key === "firstName" && issue.path[0] === "firstName" ? firstNameMessage : message(issue.message)
  }
  return errors
}

/** Alta breve al iniciar una consulta: el mismo formulario, reducido a la identificación (mockup 07). */
export function QuickStart({ onClose, onStarted }: { onClose: () => void; onStarted: (id: string) => void }) {
  const t = useTranslations("consultations.quickStart")
  const ts = useTranslations("consultations.selection")
  // Un aviso del contrato que ya sea clave de messages/* se traduce; el texto heredado se muestra tal cual.
  const all = useTranslations()
  const message = (text: string) => (all.has(text as never) ? all(text as never) : text)
  const [value, setValue] = useState<Registration>(START)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [uncertain, setUncertain] = useState(false)
  const operation = useRef<string | null>(null)
  const existing = useRef<Record<string, string>>({})
  const lock = useRef(false)
  const attempt = useRef<Record<string, unknown> | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const summary = useRef<HTMLDivElement>(null)
  const match = useDocumentMatches(value)
  const today = deviceDay()
  useWorkProtection(busy || uncertain || !!value.firstName || !!value.lastName)
  const identity = (): QuickIdentity => ({
    firstName: value.firstName,
    lastName: value.noLastName ? "" : value.lastName,
    noLastName: value.noLastName,
    dni: value.documentUnknown ? "" : value.dni,
    documentType: value.documentType,
    documentCountry: value.documentUnknown ? "" : value.documentCountry,
    birthDate: value.birthDateUnknown ? "" : value.birthDate,
    gender: value.gender,
  })
  function set<K extends keyof Registration>(key: K, next: Registration[K]) {
    setValue((v) => ({ ...v, [key]: next }))
    setErrors((e) => ({ ...e, [key]: "" }))
  }
  async function begin(request: Record<string, unknown>) {
    const r = await fetch("/api/consultations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(20000),
    })
    return { r, d: await r.json() }
  }
  async function start() {
    if (lock.current) return
    if (!uncertain) {
      const found = briefErrors(identity(), t("firstName"), message)
      setErrors(found)
      setSubmitted(true)
      if (Object.keys(found).length) {
        requestAnimationFrame(() => {
          body.current?.scrollTo({ top: 0 })
          summary.current?.focus()
        })
        return
      }
    }
    lock.current = true
    setBusy(true)
    setError("")
    operation.current ??= crypto.randomUUID()
    attempt.current ??= { operationId: operation.current, identity: quickIdentitySchema.parse(identity()), confirmedMatches: match.confirmed }
    try {
      const { r, d } = await begin(attempt.current)
      if (r.status === 409 && d.code === "document_match") {
        match.setMatches(d.matches)
        attempt.current = null
        setUncertain(false)
        return
      }
      if (!r.ok || !d.consultationId) {
        if (r.status < 500 || d.code === "disabled") {
          attempt.current = null
          setUncertain(false)
        } else setUncertain(true)
        throw Error(d.error || t("startFailed"))
      }
      setUncertain(false)
      onStarted(d.consultationId)
    } catch (e) {
      if (attempt.current) setUncertain(true)
      setError(e instanceof Error && e.name !== "TypeError" && e.name !== "TimeoutError" ? e.message : t("startUnconfirmed"))
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  // «Usar esta ficha» inicia la consulta con el paciente existente; cada ficha tiene su propio intento reintentable.
  async function startWithExisting(patientId: string) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError("")
    existing.current[patientId] ??= crypto.randomUUID()
    try {
      const { r, d } = await begin({ operationId: existing.current[patientId], patientId })
      if (!r.ok || typeof d.consultationId !== "string") throw new Error()
      onStarted(d.consultationId)
    } catch {
      setError(t("existingFailed"))
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  const blocked = !uncertain && (match.checking || !!match.error || match.unresolved)
  return (
    <PatientDialog
      busy={busy}
      title={t("title")}
      description={t("description")}
      bodyRef={body}
      onRequestClose={() => {
        if (!busy && !uncertain) onClose()
      }}
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        document.getElementById("brief-firstName")?.focus()
      }}
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy || uncertain} onClick={onClose} className="mr-auto">
            <ArrowLeft aria-hidden="true" />
            {t("backToSearch")}
          </Button>
          <Button type="button" disabled={busy || blocked} onClick={() => void start()}>
            {busy ? ts("starting") : uncertain ? t("checkStart") : t("create")}
          </Button>
        </>
      }
    >
      <p className="mb-5 text-body-sm text-ink-muted">{t("intro")}</p>
      {submitted && <ErrorSummary prefix="brief" errors={errors} summaryRef={summary} />}
      {error && (
        <p role="alert" className="mb-5 rounded-control border border-danger-border bg-danger-soft p-4 text-body-sm font-medium text-danger-ink">
          {error}
          {uncertain && ` ${t("uncertainHint")}`}
        </p>
      )}
      <PatientFields
        mode="brief"
        prefix="brief"
        value={value}
        set={set}
        errors={errors}
        today={today}
        disabled={busy || uncertain}
        matches={
          <>
            <MatchCheckStatus checking={match.checking} error={match.error} onRetry={match.retry} />
            <MatchNotice
              matches={match.matches}
              value={value}
              today={today}
              useLabel={t("useRecord")}
              disabled={busy || uncertain}
              separate={!match.unresolved}
              onUse={(id) => void startWithExisting(id)}
              onSeparate={async () => {
                if (
                  await confirmAction({
                    title: t("separateTitle"),
                    description: t("separateDescription"),
                    confirmLabel: t("separateConfirm"),
                    cancelLabel: t("separateCancel"),
                  })
                )
                  match.confirmAll()
              }}
            />
          </>
        }
      />
    </PatientDialog>
  )
}
