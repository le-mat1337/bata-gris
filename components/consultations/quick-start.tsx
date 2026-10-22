"use client"
import { useRef, useState } from "react"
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
// El contrato del alta breve no siempre indica el campo: se ubica cada mensaje junto al control que lo resuelve.
const FIELD_OF: Record<string, string> = {
  "Completá apellido o elegí Sin apellido": "lastName",
  "Fecha de nacimiento inválida": "birthDate",
  "Ingresá documento o fecha de nacimiento": "birthDate",
}
function briefErrors(identity: QuickIdentity) {
  const parsed = quickIdentitySchema.safeParse(identity)
  if (parsed.success) return {}
  const errors: Record<string, string> = {}
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? FIELD_OF[issue.message] ?? "firstName")
    const message = key === "firstName" && issue.path[0] === "firstName" ? "Ingresá el nombre" : issue.message
    errors[key] ||= message
  }
  return errors
}

/** Alta breve al iniciar una consulta: el mismo formulario, reducido a la identificación (mockup 07). */
export function QuickStart({ onClose, onStarted }: { onClose: () => void; onStarted: (id: string) => void }) {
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
      const found = briefErrors(identity())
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
        throw Error(d.error || "No se pudo iniciar la consulta.")
      }
      setUncertain(false)
      onStarted(d.consultationId)
    } catch (e) {
      if (attempt.current) setUncertain(true)
      setError(e instanceof Error && e.name !== "TypeError" && e.name !== "TimeoutError" ? e.message : "No se pudo confirmar el inicio.")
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
      setError("No se pudo comprobar el inicio con esa ficha. Reintentá: se comprueba el mismo intento sin duplicar la consulta.")
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  const blocked = !uncertain && (match.checking || !!match.error || match.unresolved)
  return (
    <PatientDialog
      busy={busy}
      title="Nuevo paciente"
      description="Para iniciar la consulta"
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
            Volver a buscar
          </Button>
          <Button type="button" disabled={busy || blocked} onClick={() => void start()}>
            {busy ? "Iniciando consulta…" : uncertain ? "Comprobar inicio" : "Crear ficha e iniciar consulta"}
          </Button>
        </>
      }
    >
      <p className="mb-5 text-body-sm text-ink-muted">
        Solo lo necesario para empezar. Contacto, domicilio y cobertura se completan después en la ficha.
      </p>
      {submitted && <ErrorSummary prefix="brief" errors={errors} summaryRef={summary} />}
      {error && (
        <p role="alert" className="mb-5 rounded-control border border-danger-border bg-danger-soft p-4 text-body-sm font-medium text-danger-ink">
          {error}
          {uncertain && " Comprobá el inicio con el mismo intento antes de cambiar los datos."}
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
              useLabel="Usar esta ficha"
              disabled={busy || uncertain}
              separate={!match.unresolved}
              onUse={(id) => void startWithExisting(id)}
              onSeparate={async () => {
                if (
                  await confirmAction({
                    title: "¿Crear una ficha separada?",
                    description:
                      "Confirmá que verificaste las identidades mostradas. Se creará otra ficha con el mismo documento; no se fusionarán registros ni historiales.",
                    confirmLabel: "Confirmar ficha separada",
                    cancelLabel: "Volver a revisar",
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
