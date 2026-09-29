"use client"
import { useEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowRight, Check, Pencil, X } from "lucide-react"
import { getCountries, getCountryCallingCode } from "libphonenumber-js"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { CountryPicker } from "./country-picker"
import { countryName, isCountry } from "@/lib/patients/countries"
import {
  initialRegistration,
  registrationPayload,
  registrationSchema,
  documentSchema,
  STEP_FIELDS,
  type Registration,
} from "@/lib/patients/registration"
import { patientAge } from "@/lib/patients/directory"
import { useWorkProtection } from "@/components/consultations/work-protection"

export type RegisteredPatient = { id: string }
type Match = { id: string; full_name: string | null; birth_date: string | null; dni: string | null }
const steps = ["Identificación", "Contacto", "Cobertura"]
const genders = {
  female: "Femenino",
  male: "Masculino",
  non_binary: "No binario",
  other: "Otro",
  unknown: "No informado",
}
const dateLabel = (v: string) => (v ? v.split("-").reverse().join("/") : "No informada")
/** Se monta por intento. onComplete también devuelve la ficha existente elegida. */
export function NewPatientModal({
  onClose,
  onComplete,
  returnFocus,
}: {
  onClose: () => void
  onComplete: (patient: RegisteredPatient) => void
  returnFocus?: () => void
}) {
  const [value, setValue] = useState<Registration>({ ...initialRegistration })
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [uncertain, setUncertain] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [matches, setMatches] = useState<Match[]>([])
  const [confirmed, setConfirmed] = useState<string[]>([])
  const [checking, setChecking] = useState(false)
  const [matchError, setMatchError] = useState("")
  const [matchRevision, setMatchRevision] = useState(0)
  const [separate, setSeparate] = useState(false)
  const attempt = useRef<string | null>(null)
  const sent = useRef<object | null>(null)
  const lock = useRef(false)
  const content = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const matchSequence = useRef(0)
  const dirty = JSON.stringify(value) !== JSON.stringify(initialRegistration)
  useWorkProtection(dirty || busy || uncertain)
  const payload = registrationPayload(value)
  const today = new Date().toLocaleDateString("sv-SE")
  const age = payload.birthDate
    ? patientAge({ birth_date: payload.birthDate, age: null }, today)
    : ""
  useEffect(() => {
    heading.current?.focus()
    content.current?.scrollTo(0, 0)
  }, [step])
  useEffect(() => {
    const viewport = window.visualViewport
    const update = () => {
      document.documentElement.style.setProperty(
        "--patient-viewport-height",
        `${viewport?.height || window.innerHeight}px`,
      )
      document.documentElement.style.setProperty(
        "--patient-viewport-top",
        `${viewport?.offsetTop || 0}px`,
      )
    }
    update()
    viewport?.addEventListener("resize", update)
    viewport?.addEventListener("scroll", update)
    return () => {
      viewport?.removeEventListener("resize", update)
      viewport?.removeEventListener("scroll", update)
    }
  }, [])
  useEffect(() => {
    const sequence = ++matchSequence.current
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setMatches([])
      setConfirmed([])
      setMatchError("")
      const doc = documentSchema.safeParse(
        registrationPayload({
          ...initialRegistration,
          documentType: value.documentType,
          documentCountry: value.documentCountry,
          dni: value.dni,
          documentUnknown: value.documentUnknown,
        }),
      )
      if (!doc.success || doc.data.documentUnknown) {
        setChecking(false)
        return
      }
      setChecking(true)
      try {
        const r = await fetch("/api/patients/matches", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(doc.data),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        })
        if (!r.ok) throw new Error()
        const data = await r.json()
        if (sequence === matchSequence.current) setMatches(data.matches)
      } catch {
        if (!controller.signal.aborted && sequence === matchSequence.current)
          setMatchError("No se pudieron comprobar coincidencias. Reintentá antes de continuar.")
      } finally {
        if (sequence === matchSequence.current) setChecking(false)
      }
    }, 450)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [value.dni, value.documentType, value.documentCountry, value.documentUnknown, matchRevision])
  function set<K extends keyof Registration>(key: K, next: Registration[K]) {
    setValue((v) => ({ ...v, [key]: next }))
    if (["dni", "documentType", "documentCountry", "documentUnknown"].includes(key)) {
      setConfirmed([])
      setMatches([])
      setChecking(true)
      setMatchError("")
    }
    setErrors((e) => ({ ...e, [key]: "" }))
  }
  function validate(field?: keyof Registration, all = false) {
    const parsed = registrationSchema.safeParse(payload)
    const issues = parsed.success
      ? []
      : parsed.error.issues.filter(
          (i) =>
            all ||
            (field
              ? i.path[0] === field
              : STEP_FIELDS[step].includes(i.path[0] as keyof Registration)),
        )
    const next = Object.fromEntries(issues.map((i) => [i.path[0], i.message]))
    setErrors((e) => (field ? { ...e, [field]: next[field] || "" } : next))
    if (issues.length && !field) {
      const key = issues[0].path[0] as keyof Registration
      if (all) setStep(STEP_FIELDS.findIndex((s) => s.includes(key)))
      setTimeout(() => document.getElementById(`new-${key}`)?.focus(), 50)
    }
    return !issues.length
  }
  const unresolved = matches.some((m) => !confirmed.includes(m.id))
  function close() {
    if (busy) return
    if (dirty || uncertain) setDiscard(true)
    else onClose()
  }
  async function save() {
    if (lock.current || (!uncertain && !validate(undefined, true))) return
    lock.current = true
    setBusy(true)
    setError("")
    if (!attempt.current) attempt.current = crypto.randomUUID()
    if (!sent.current)
      sent.current = { data: payload, attemptId: attempt.current, confirmedMatchIds: confirmed }
    try {
      const r = await fetch("/api/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sent.current),
        signal: AbortSignal.timeout(20000),
      })
      const data = await r.json()
      if (r.status === 409 && data.code === "document_match") {
        setMatches(data.matches)
        setConfirmed([])
        setStep(0)
        setError(data.error)
        sent.current = null
        setUncertain(false)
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
        "No se pudo confirmar la respuesta. Tus datos siguen aquí. Reintentá el mismo guardado: se recuperará la ficha si ya se creó, sin duplicarla.",
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const fieldError = (key: keyof Registration) =>
    errors[key] && (
      <p id={`new-${key}-error`} role="alert" className="mt-1 text-xs text-destructive">
        {errors[key]}
      </p>
    )
  const field = (
    key: keyof Registration,
    label: string,
    options: { type?: string; disabled?: boolean; required?: boolean; placeholder?: string } = {},
  ) => (
    <div className="min-w-0">
      <label className="mb-1.5 block text-sm font-medium" htmlFor={`new-${key}`}>
        {label}
        {options.required && <span className="text-destructive"> *</span>}
      </label>
      <Input
        id={`new-${key}`}
        className="sm:h-9 sm:min-h-9"
        value={
          key === "birthDate" && /^\d{4}-\d{2}-\d{2}$/.test(value.birthDate)
            ? dateLabel(value.birthDate)
            : String(value[key])
        }
        type={key === "birthDate" ? "text" : options.type || "text"}
        inputMode={key === "birthDate" ? "numeric" : undefined}
        placeholder={key === "birthDate" ? "dd/mm/aaaa" : options.placeholder}
        disabled={busy || uncertain || options.disabled}
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `new-${key}-error` : undefined}
        onChange={(e) => {
          const raw = e.target.value
          set(
            key,
            (key === "birthDate" && /^\d{2}\/\d{2}\/\d{4}$/.test(raw)
              ? raw.split("/").reverse().join("-")
              : raw) as never,
          )
        }}
        onBlur={() => validate(key)}
      />
      {fieldError(key)}
    </div>
  )
  const toggle = (key: keyof Registration, label: string) => (
    <label className="flex min-h-9 items-center gap-2 text-sm text-muted-foreground">
      <input
        type="checkbox"
        checked={!!value[key]}
        disabled={busy || uncertain}
        onChange={(e) => set(key, e.target.checked as never)}
      />
      {label}
    </label>
  )
  const country = (key: "country" | "documentCountry" | "nationalities", label: string) => (
    <div>
      <label className="mb-1.5 block text-sm font-medium" htmlFor={`new-${key}`}>
        {label}
      </label>
      <CountryPicker
        id={`new-${key}`}
        multiple={key === "nationalities"}
        value={key === "nationalities" ? value.nationalities : value[key] ? [value[key]] : []}
        onChange={(codes) => set(key, key === "nationalities" ? codes : codes[0] || "")}
        disabled={busy || uncertain}
        invalid={!!errors[key]}
        onBlur={() => validate(key)}
      />
      {fieldError(key)}
    </div>
  )
  const exception = (active: boolean) =>
    active && (
      <p className="text-xs text-muted-foreground">
        Se guardará como no informado. Desmarcá para recuperar lo escrito.
      </p>
    )
  const summary = [
    <>
      {payload.firstName} {payload.noLastName ? "(sin apellido)" : payload.lastName}
      <br />
      {payload.documentUnknown
        ? "Documento no informado"
        : `${{ dni: "DNI", passport: "Pasaporte", other: "Otro documento" }[payload.documentType]} ${payload.dni} · ${countryName(payload.documentCountry)}`}
      <br />
      Nacimiento: {dateLabel(payload.birthDate)}
      {age && ` · ${age}`}
      <br />
      {genders[value.gender]} · Nacionalidades:{" "}
      {value.nationalities.map(countryName).join(", ") || "No informadas"}
    </>,
    <>
      {payload.noContact
        ? "Sin contacto disponible"
        : [payload.phone, payload.email].filter(Boolean).join(" · ")}
      {payload.contactOwner === "responsible" && (
        <>
          <br />
          Contacto de {payload.responsibleName} ({payload.responsibleRelationship})
        </>
      )}
      <br />
      {[
        payload.address,
        payload.apartment,
        payload.locality,
        payload.country && countryName(payload.country),
        payload.postalCode,
      ]
        .filter(Boolean)
        .join(" · ") || "Domicilio no informado"}
    </>,
    <>
      {value.coverageStatus === "with_coverage"
        ? `Con cobertura · ${payload.coverage || "Nombre no informado"}`
        : value.coverageStatus === "without_coverage"
          ? "Sin cobertura"
          : "No informada"}
    </>,
  ]
  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            returnFocus?.()
          }}
          className="tone-patient flex h-[var(--patient-viewport-height,100dvh)] max-h-[var(--patient-viewport-height,100dvh)] max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 top-[var(--patient-viewport-top,0px)] translate-y-0 sm:top-[50%] sm:h-auto sm:max-h-[min(900px,calc(var(--patient-viewport-height,100dvh)-40px))] sm:max-w-[840px] sm:translate-y-[-50%] sm:rounded-xl [&>button]:hidden"
        >
          <header className="panel-heading shrink-0 px-5 pb-3 pt-5 sm:px-7">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-2xl font-bold">Nuevo paciente</DialogTitle>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Cerrar nuevo paciente"
                onClick={close}
                disabled={busy}
              >
                <X className="size-5" />
              </Button>
            </div>
            <DialogDescription className="sr-only">
              Alta de paciente en tres pasos. Guardá al confirmar el último paso.
            </DialogDescription>
            <ol className="my-4 flex items-center justify-center gap-2 sm:gap-4">
              {steps.map((s, i) => (
                <li
                  key={s}
                  aria-current={step === i ? "step" : undefined}
                  className={`flex items-center gap-1.5 text-xs sm:gap-2 sm:text-sm ${i <= step ? "text-brand-ink" : "text-muted-foreground"}`}
                >
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full ${i <= step ? "bg-brand text-white" : "bg-white text-slate-600"}`}
                  >
                    {i < step ? <Check className="size-4" /> : i + 1}
                  </span>
                  {s}
                  {i < 2 && (
                    <span aria-hidden className="ml-1 hidden h-px w-12 bg-border sm:block" />
                  )}
                </li>
              ))}
            </ol>
          </header>
          <div
            ref={content}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-7"
          >
            <p className="text-xs text-muted-foreground">Paso {step + 1} de 3</p>
            <h2 tabIndex={-1} ref={heading} className="mt-2 text-2xl font-bold outline-none">
              {["Identificá al paciente", "Contacto y domicilio", "Cobertura y confirmación"][step]}
            </h2>
            <p className="mb-4 mt-1 text-sm text-muted-foreground">
              {
                [
                  "Los campos con * son obligatorios.",
                  "Ingresá un teléfono o email, o indicá que no hay contacto disponible.",
                  "Revisá los datos antes de guardar.",
                ][step]
              }
            </p>
            <fieldset disabled={busy || uncertain} className="space-y-3">
              {step === 0 && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {field("firstName", "Nombre", { required: true })}
                    <div>
                      {field("lastName", "Apellido", {
                        required: !value.noLastName,
                        disabled: value.noLastName,
                      })}
                      {toggle("noLastName", "Sin apellido")}
                      {value.noLastName && (
                        <p className="text-xs text-muted-foreground">
                          Se registrará nombre único. Desmarcá para recuperar el apellido.
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="new-documentType"
                        className="mb-1.5 block text-sm font-medium"
                      >
                        Tipo de documento
                      </label>
                      <select
                        id="new-documentType"
                        className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                        value={value.documentType}
                        disabled={value.documentUnknown}
                        onChange={(e) =>
                          set("documentType", e.target.value as Registration["documentType"])
                        }
                      >
                        <option value="dni">DNI</option>
                        <option value="passport">Pasaporte</option>
                        <option value="other">Otro documento</option>
                      </select>
                    </div>
                    <div>
                      {field("dni", "Número de documento", { disabled: value.documentUnknown })}
                      {toggle("documentUnknown", "No dispone / No informado")}
                    </div>
                  </div>
                  {value.documentUnknown
                    ? exception(true)
                    : country("documentCountry", "País emisor")}
                  {checking && (
                    <p role="status" className="text-sm">
                      Comprobando coincidencias…
                    </p>
                  )}
                  {matchError && (
                    <div role="alert">
                      <p>{matchError}</p>
                      <Button variant="outline" onClick={() => setMatchRevision((n) => n + 1)}>
                        Reintentar coincidencias
                      </Button>
                    </div>
                  )}
                  {matches.length > 0 && (
                    <section className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
                      <h3 className="font-semibold">Coincidencias de documento</h3>
                      <p className="text-sm">
                        Verificá la identidad. Una coincidencia no implica que sea la misma persona.
                      </p>
                      {matches.map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm"
                        >
                          <span>
                            {m.full_name || "Nombre no informado"} · {m.dni}
                            <br />
                            Nacimiento: {dateLabel(m.birth_date || "")}
                          </span>
                          <Button variant="outline" onClick={() => onComplete({ id: m.id })}>
                            Usar esta ficha
                          </Button>
                        </div>
                      ))}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          onClick={() => document.getElementById("new-dni")?.focus()}
                        >
                          Corregir documento
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => setSeparate(true)}
                          disabled={!unresolved}
                        >
                          {unresolved ? "Crear ficha separada" : "Ficha separada confirmada"}
                        </Button>
                      </div>
                    </section>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      {field("birthDate", "Fecha de nacimiento", {
                        type: "date",
                        disabled: value.birthDateUnknown,
                      })}
                      {age && !value.birthDateUnknown && (
                        <p className="mt-1 text-sm text-primary">{age}</p>
                      )}
                      {toggle("birthDateUnknown", "Fecha no informada")}
                      {exception(value.birthDateUnknown)}
                    </div>
                    <div>
                      <label htmlFor="new-gender" className="mb-1.5 block text-sm font-medium">
                        Género <span className="font-normal text-muted-foreground">(opcional)</span>
                      </label>
                      <select
                        id="new-gender"
                        className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                        value={value.gender}
                        onChange={(e) => set("gender", e.target.value as Registration["gender"])}
                      >
                        {Object.entries(genders).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {country("nationalities", "Nacionalidad (opcional)")}
                  <p className="text-xs text-muted-foreground">Podés seleccionar más de una.</p>
                </>
              )}
              {step === 1 && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="new-phone" className="mb-1.5 block text-sm font-medium">
                        Teléfono
                      </label>
                      <div className="flex gap-2">
                        <select
                          id="new-phoneCountry"
                          aria-label="País / prefijo del teléfono"
                          aria-invalid={!!errors.phoneCountry}
                          aria-describedby={
                            errors.phoneCountry ? "new-phoneCountry-error" : undefined
                          }
                          className="h-11 w-32 shrink-0 rounded-md border bg-white px-2 text-sm sm:h-9"
                          disabled={value.noContact}
                          value={value.phoneCountry}
                          onChange={(e) => set("phoneCountry", e.target.value)}
                          onBlur={() => validate("phoneCountry")}
                        >
                          <option value="">País / prefijo</option>
                          {getCountries()
                            .filter(isCountry)
                            .sort((a, b) => countryName(a).localeCompare(countryName(b), "es"))
                            .map((c) => (
                              <option key={c} value={c}>
                                {countryName(c)} +{getCountryCallingCode(c)}
                              </option>
                            ))}
                        </select>
                        <Input
                          id="new-phone"
                          type="tel"
                          className="min-w-0 sm:h-9 sm:min-h-9"
                          value={value.phone}
                          disabled={value.noContact}
                          aria-invalid={!!errors.phone}
                          aria-describedby={errors.phone ? "new-phone-error" : undefined}
                          onChange={(e) => set("phone", e.target.value)}
                          onBlur={() => validate("phone")}
                        />
                      </div>
                      {fieldError("phoneCountry")}
                      {fieldError("phone")}
                    </div>
                    {field("email", "Email", { type: "email", disabled: value.noContact })}
                  </div>
                  <div>
                    {toggle("noContact", "Sin contacto disponible")}
                    {exception(value.noContact)}
                  </div>
                  {!value.noContact && (
                    <>
                      <label className="flex min-h-9 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={value.contactOwner === "responsible"}
                          onChange={(e) =>
                            set("contactOwner", e.target.checked ? "responsible" : "patient")
                          }
                        />
                        El contacto pertenece a un responsable
                      </label>
                      {value.contactOwner === "responsible" && (
                        <div className="grid gap-4 sm:grid-cols-2">
                          {field("responsibleName", "Nombre del responsable", { required: true })}
                          {field("responsibleRelationship", "Vínculo con el paciente", {
                            required: true,
                          })}
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">
                        El formato válido no verifica la pertenencia del teléfono ni del email.
                      </p>
                    </>
                  )}
                  <h3 className="border-t pt-4 text-lg font-semibold">
                    Domicilio{" "}
                    <span className="text-sm font-normal text-muted-foreground">(opcional)</span>
                  </h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {country("country", "País de residencia")}
                    {field("locality", "Localidad")}
                  </div>
                  {field("address", "Dirección")}
                  <div className="grid gap-4 sm:grid-cols-2">
                    {field("apartment", "Piso / departamento (opcional)")}
                    {field("postalCode", "Código postal (opcional)")}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Completá el país si ingresás un domicilio.
                  </p>
                </>
              )}
              {step === 2 && (
                <>
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium">
                      Situación de cobertura <span className="text-destructive">*</span>
                    </legend>
                    <div
                      className="grid gap-2 sm:grid-cols-3"
                      role="radiogroup"
                      aria-label="Situación de cobertura"
                      aria-invalid={!!errors.coverageStatus}
                    >
                      {(
                        [
                          ["with_coverage", "Con cobertura"],
                          ["without_coverage", "Sin cobertura"],
                          ["unknown", "No informada"],
                        ] as const
                      ).map(([v, l], i) => (
                        <label
                          key={v}
                          className={`flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm ${value.coverageStatus === v ? "border-primary bg-primary/5 text-primary" : ""}`}
                        >
                          <input
                            id={i === 0 ? "new-coverageStatus" : undefined}
                            type="radio"
                            name="coverageStatus"
                            aria-describedby={
                              errors.coverageStatus ? "new-coverageStatus-error" : undefined
                            }
                            value={v}
                            checked={value.coverageStatus === v}
                            onChange={() => set("coverageStatus", v)}
                          />
                          {l}
                        </label>
                      ))}
                    </div>
                    {fieldError("coverageStatus")}
                  </fieldset>
                  {value.coverageStatus === "with_coverage" && (
                    <div>
                      {field("coverage", "Obra social / prepaga", {
                        disabled: value.coverageNameUnknown,
                      })}
                      {toggle("coverageNameUnknown", "Nombre de cobertura no informado")}
                      {exception(value.coverageNameUnknown)}
                    </div>
                  )}
                  <h3 className="border-t pt-4 text-lg font-semibold">Resumen del paciente</h3>
                  <div className="rounded-lg bg-slate-100 px-4">
                    {summary.map((s, i) => (
                      <section
                        key={i}
                        className="grid gap-2 border-b py-3 text-sm last:border-0 sm:grid-cols-[150px_minmax(0,1fr)_auto]"
                      >
                        <h4 className="font-semibold">
                          {["Identificación", "Contacto y domicilio", "Cobertura"][i]}
                        </h4>
                        <p className="break-words text-muted-foreground">{s}</p>
                        <button
                          type="button"
                          className="flex min-h-9 items-center gap-1 self-start text-primary"
                          onClick={() => setStep(i)}
                          aria-label={`Editar ${steps[i]}`}
                        >
                          <Pencil className="size-4" />
                          Editar
                        </button>
                      </section>
                    ))}
                  </div>
                </>
              )}
            </fieldset>
            {error && (
              <p
                role="alert"
                className="mt-4 rounded-md border border-destructive/30 p-3 text-sm text-destructive"
              >
                {error}
              </p>
            )}
          </div>
          <footer className="flex shrink-0 items-center gap-2 border-t bg-white px-5 py-4 sm:px-7">
            {step > 0 && (
              <Button
                variant="outline"
                onClick={() => setStep((s) => s - 1)}
                disabled={busy || uncertain}
              >
                <ArrowLeft className="mr-1 size-4" />
                Atrás
              </Button>
            )}
            <Button variant="ghost" onClick={close} disabled={busy}>
              Cancelar
            </Button>
            <Button
              className="ml-auto"
              tone={step === 2 || uncertain ? "success" : "patient"}
              disabled={
                busy || (!uncertain && step === 0 && (checking || !!matchError || unresolved))
              }
              onClick={() => {
                if (uncertain || step === 2) void save()
                else if (validate()) setStep((s) => s + 1)
              }}
            >
              {busy
                ? "Guardando…"
                : uncertain
                  ? "Reintentar guardado"
                  : step === 2
                    ? "Guardar paciente"
                    : "Continuar"}
              {!busy && <ArrowRight className="ml-2 size-4" />}
            </Button>
          </footer>
        </DialogContent>
      </Dialog>
      <AlertDialog open={discard} onOpenChange={setDiscard}>
        <AlertDialogContent>
          <AlertDialogTitle>¿Descartar el alta?</AlertDialogTitle>
          <AlertDialogDescription>
            {uncertain
              ? "El alta pudo completarse. Reintentá el guardado para recuperar su resultado antes de cerrar. Si salís, revisá Pacientes antes de iniciar otra alta."
              : "Se perderán los datos que escribiste. Todavía no se guardó la ficha."}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir editando</AlertDialogCancel>
            <AlertDialogAction tone="danger" onClick={onClose}>Descartar y cerrar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={separate} onOpenChange={setSeparate}>
        <AlertDialogContent>
          <AlertDialogTitle>¿Crear una ficha separada?</AlertDialogTitle>
          <AlertDialogDescription>
            Confirmá que verificaste las identidades mostradas. Se creará otra ficha con el mismo
            documento; no se fusionarán registros ni historiales.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver a revisar</AlertDialogCancel>
            <AlertDialogAction onClick={() => setConfirmed(matches.map((m) => m.id))}>
              Confirmar ficha separada
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
