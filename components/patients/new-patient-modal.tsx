"use client"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { confirmAction } from "@/components/ui/confirm-dialog"
import {
  initialRegistration,
  registrationPayload,
  registrationSchema,
  type Registration,
} from "@/lib/patients/registration"
import { useWorkProtection } from "@/components/consultations/work-protection"
import {
  deviceDay,
  ErrorSummary,
  firstErrors,
  MatchCheckStatus,
  MatchNotice,
  PatientDialog,
  PatientFields,
  SectionNav,
  useDocumentMatches,
} from "./patient-form"

export type RegisteredPatient = { id: string }
// Argentina preelegida como país del documento y del teléfono; el prefijo solo se guarda si hay teléfono.
const START: Registration = { ...initialRegistration, documentCountry: "AR", phoneCountry: "AR" }

/** Alta completa en una sola página (mockup 07). Se monta por intento; onComplete también devuelve la ficha existente elegida. */
export function NewPatientModal({
  onClose,
  onComplete,
  returnFocus,
}: {
  onClose: () => void
  onComplete: (patient: RegisteredPatient) => void
  returnFocus?: () => void
}) {
  const [value, setValue] = useState<Registration>(START)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [uncertain, setUncertain] = useState(false)
  const attempt = useRef<string | null>(null)
  const sent = useRef<object | null>(null)
  const lock = useRef(false)
  const body = useRef<HTMLDivElement>(null)
  const summary = useRef<HTMLDivElement>(null)
  const match = useDocumentMatches(value)
  const today = deviceDay()
  const dirty = JSON.stringify(value) !== JSON.stringify(START)
  useWorkProtection(dirty || busy || uncertain)
  const payload = () => registrationPayload({ ...value, phoneCountry: value.phone ? value.phoneCountry : "" })
  const issues = () => {
    const parsed = registrationSchema.safeParse(payload())
    return parsed.success ? {} : firstErrors(parsed.error.issues)
  }
  function set<K extends keyof Registration>(key: K, next: Registration[K]) {
    setValue((v) => ({ ...v, [key]: next }))
    setErrors((e) => ({ ...e, [key]: "" }))
  }
  // Antes del primer intento solo se avisan formatos de lo ya escrito, no los campos vacíos.
  function validate(key: keyof Registration) {
    const written = value[key]
    if (!submitted && !(typeof written === "string" && written.trim())) return
    setErrors((e) => ({ ...e, [key]: issues()[key] || "" }))
  }
  async function close() {
    if (busy) return
    if (
      (dirty || uncertain) &&
      !(await confirmAction({
        title: "¿Descartar el alta?",
        description: uncertain
          ? "El alta pudo completarse. Reintentá el guardado para recuperar su resultado antes de cerrar. Si salís, revisá Pacientes antes de iniciar otra alta."
          : "Se perderán los datos que escribiste. Todavía no se guardó la ficha.",
        confirmLabel: "Descartar y cerrar",
        cancelLabel: "Seguir editando",
        tone: "danger",
      }))
    )
      return
    onClose()
  }
  async function save() {
    if (lock.current) return
    if (!uncertain) {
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
    }
    lock.current = true
    setBusy(true)
    setError("")
    attempt.current ??= crypto.randomUUID()
    sent.current ??= { data: payload(), attemptId: attempt.current, confirmedMatchIds: match.confirmed }
    try {
      const r = await fetch("/api/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sent.current),
        signal: AbortSignal.timeout(20000),
      })
      const data = await r.json()
      if (r.status === 409 && data.code === "document_match") {
        match.setMatches(data.matches)
        sent.current = null
        setUncertain(false)
        requestAnimationFrame(() => document.getElementById("new-dni")?.scrollIntoView({ block: "center" }))
        return
      }
      if (!r.ok) {
        if (r.status >= 500) throw new Error()
        sent.current = null
        setUncertain(false)
        setError(data.error || "No se pudo guardar. Revisá los datos y reintentá.")
        return
      }
      if (typeof data.patientId !== "string") throw new Error()
      onComplete({ id: data.patientId })
    } catch {
      setUncertain(true)
      setError(
        "No se pudo confirmar la respuesta. Tus datos siguen acá. Reintentá el mismo guardado: se recupera la ficha si ya se creó, sin duplicarla.",
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const blocked = !uncertain && (match.checking || !!match.error || match.unresolved)
  return (
    <PatientDialog
      wide
      busy={busy}
      title="Nuevo paciente"
      description="Los campos con * son obligatorios. Si un dato no se conoce, marcalo como no informado."
      bodyRef={body}
      onRequestClose={() => void close()}
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        document.getElementById("new-firstName")?.focus()
      }}
      onCloseAutoFocus={(e) => {
        e.preventDefault()
        returnFocus?.()
      }}
      footer={
        <>
          {match.unresolved && !uncertain && (
            <p className="mr-auto text-body-sm text-ink-muted">Elegí la ficha existente o confirmá una ficha separada.</p>
          )}
          <Button type="button" variant="outline" disabled={busy} onClick={() => void close()}>
            Cancelar
          </Button>
          <Button type="button" disabled={busy || blocked} onClick={() => void save()}>
            {busy ? "Guardando paciente…" : uncertain ? "Reintentar guardado" : "Guardar paciente"}
          </Button>
        </>
      }
    >
      <SectionNav prefix="new" container={body} withComplementary={false} />
      {submitted && <ErrorSummary prefix="new" errors={errors} summaryRef={summary} />}
      {error && (
        <p role="alert" className="mb-5 rounded-control border border-danger-border bg-danger-soft p-4 text-body-sm font-medium text-danger-ink">
          {error}
        </p>
      )}
      <PatientFields
        mode="full"
        prefix="new"
        value={value}
        set={set}
        errors={errors}
        today={today}
        disabled={busy || uncertain}
        validate={validate}
        matches={
          <>
            <MatchCheckStatus checking={match.checking} error={match.error} onRetry={match.retry} />
            <MatchNotice
              matches={match.matches}
              value={value}
              today={today}
              disabled={busy || uncertain}
              separate={!match.unresolved}
              onUse={(id) => onComplete({ id })}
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
