"use client"
// Formulario único de paciente (rework L2, mockup 07): alta breve, alta completa y edición
// comparten secciones, rótulos y controles. Las reglas siguen en lib/patients/registration.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { Check, CircleAlert, TriangleAlert } from "lucide-react"
import { getCountries, getCountryCallingCode } from "libphonenumber-js"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { NativeSelect } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { CountryPicker } from "./country-picker"
import { PatientAvatar } from "./patient-avatar"
import { countryName, isCountry } from "@/lib/patients/countries"
import {
  documentSchema,
  initialRegistration,
  normalizeDocument,
  registrationPayload,
  type Registration,
} from "@/lib/patients/registration"
import { patientAge } from "@/lib/patients/directory"
import { dayInWords, patientDocument } from "@/lib/ui-patient"
import { cn } from "@/lib/utils"

export type PatientFormMode = "brief" | "full" | "edit"
export type DocumentMatch = { id: string; full_name: string | null; birth_date: string | null; dni: string | null }

export const GENDER_LABELS: Record<Registration["gender"], string> = {
  female: "Femenino",
  male: "Masculino",
  non_binary: "No binario",
  other: "Otro",
  unknown: "No informado",
}
export const DOCUMENT_LABELS: Record<Registration["documentType"], string> = { dni: "DNI", passport: "Pasaporte", other: "Otro" }
export const COVERAGE_LABELS = { with_coverage: "Con cobertura", without_coverage: "Sin cobertura", unknown: "No informada" } as const
export const SECTIONS = [
  ["identificacion", "Identificación"],
  ["contacto", "Contacto y domicilio"],
  ["cobertura", "Cobertura"],
  ["complementaria", "Información complementaria"],
] as const

/** Orden de los campos en pantalla: el resumen de errores los lista igual. */
export const FIELD_ORDER: string[] = [
  "firstName", "lastName", "documentType", "dni", "documentCountry", "birthDate", "gender", "nationalities",
  "contactOwner", "responsibleName", "responsibleRelationship", "phoneCountry", "phone", "email",
  "country", "locality", "address", "apartment", "postalCode", "coverageStatus", "coverage", "complementaryStudies",
]

// Los mensajes del contrato nombran los controles anteriores; acá se dicen con los rótulos actuales.
const FRIENDLY: Record<string, string> = {
  "Ingresá el apellido o indicá Sin apellido": "Ingresá el apellido o marcá «No tiene apellido».",
  "Completá apellido o elegí Sin apellido": "Ingresá el apellido o marcá «No tiene apellido».",
  "Ingresá una fecha real, no futura (día/mes/año), o indicá Fecha no informada":
    "Ingresá una fecha real y no futura, o marcá «No la informa».",
  "Fecha de nacimiento inválida": "Ingresá una fecha real y no futura.",
  "Ingresá documento o fecha de nacimiento": "Ingresá el documento o la fecha de nacimiento: sin documento, la fecha es necesaria.",
  "Ingresá un teléfono o email, o indicá Sin contacto disponible":
    "Ingresá un teléfono o un email, o marcá «Sin contacto disponible».",
  "Ingresá la cobertura o indicá Nombre no informado": "Ingresá la obra social o prepaga, o marcá «No sabe el nombre».",
}
export const friendlyError = (message: string) => FRIENDLY[message] ?? message

const PHONE_COUNTRIES = getCountries()
  .filter(isCountry)
  .sort((a, b) => countryName(a).localeCompare(countryName(b), "es"))

/** En celulares el teclado achica la ventana: el diálogo usa el alto visible real. */
export function useVisibleViewport() {
  useEffect(() => {
    const viewport = window.visualViewport
    const root = document.documentElement
    const update = () => {
      root.style.setProperty("--patient-viewport-height", `${viewport?.height || window.innerHeight}px`)
      root.style.setProperty("--patient-viewport-top", `${viewport?.offsetTop || 0}px`)
    }
    update()
    viewport?.addEventListener("resize", update)
    viewport?.addEventListener("scroll", update)
    return () => {
      viewport?.removeEventListener("resize", update)
      viewport?.removeEventListener("scroll", update)
    }
  }, [])
}

function Required() {
  return (
    <>
      <span className="text-danger-ink" aria-hidden="true"> *</span>
      <span className="sr-only"> (obligatorio)</span>
    </>
  )
}
function Optional() {
  return <span className="font-normal text-ink-muted"> · opcional</span>
}
function ErrorText({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={id} className="flex items-start gap-1.5 text-body-sm font-medium text-danger-ink">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {friendlyError(message)}
    </p>
  )
}
const describe = (...ids: unknown[]) => ids.filter((id): id is string => typeof id === "string" && !!id).join(" ") || undefined

function TextField({
  id, label, value, onChange, error, required, optional, hint, disabled, type = "text", inputMode, autoComplete = "off", onBlur, maxLength, className,
}: {
  id: string; label: string; value: string; onChange: (value: string) => void; error?: string; required?: boolean; optional?: boolean
  hint?: ReactNode; disabled?: boolean; type?: string; inputMode?: "numeric" | "tel" | "email" | "text"; autoComplete?: string
  onBlur?: () => void; maxLength?: number; className?: string
}) {
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <label htmlFor={id} className="block text-body-sm font-semibold">
        {label}
        {required && <Required />}
        {optional && <Optional />}
      </label>
      <ErrorText id={`${id}-error`} message={error} />
      <input
        id={id}
        className="field-input"
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        value={value}
        maxLength={maxLength}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describe(error && `${id}-error`, hint && `${id}-ayuda`)}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
      {hint && <p id={`${id}-ayuda`} className="text-body-sm text-ink-muted">{hint}</p>}
    </div>
  )
}

function CheckField({ id, label, checked, onChange, disabled }: { id: string; label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <label htmlFor={id} className="inline-flex min-h-11 items-center gap-3 text-body-sm">
      <input id={id} type="checkbox" className="size-5 shrink-0 rounded accent-[var(--brand)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

/** Opciones a la vista (radios con aspecto de botón): sin desplegables para tres o cinco opciones. */
export function ChoiceField<T extends string>({
  id, name, legend, options, value, onChange, error, hint, required, disabled,
}: {
  id: string; name: string; legend: string; options: readonly (readonly [T, string])[]; value: T | ""; onChange: (value: T) => void
  error?: string; hint?: ReactNode; required?: boolean; disabled?: boolean
}) {
  return (
    <fieldset className="min-w-0 space-y-1.5" disabled={disabled} aria-describedby={describe(error && `${id}-error`, hint && `${id}-ayuda`)}>
      <legend className="text-body-sm font-semibold">
        {legend}
        {required && <Required />}
      </legend>
      {hint && <p id={`${id}-ayuda`} className="text-body-sm text-ink-muted">{hint}</p>}
      <ErrorText id={`${id}-error`} message={error} />
      <div className="flex flex-wrap gap-2 pt-1">
        {options.map(([option, label], index) => (
          <label key={option} className="choice">
            <input
              type="radio"
              id={index === 0 ? id : undefined}
              name={name}
              value={option}
              checked={value === option}
              data-invalid={error ? "" : undefined}
              onChange={() => onChange(option)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const splitDay = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? { day: String(+match[3]), month: String(+match[2]), year: match[1] } : { day: "", month: "", year: "" }
}
// Incompleta queda inválida a propósito: la validación pide completarla en lugar de inventar un día.
const joinDay = ({ day, month, year }: { day: string; month: string; year: string }) =>
  day || month || year ? `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}` : ""

/** Fecha en día, mes y año: no depende del orden regional del selector de fecha del navegador. */
function BirthDateField({
  id, value, onChange, unknown, onUnknown, error, hint, today, disabled, onBlur,
}: {
  id: string; value: string; onChange: (value: string) => void; unknown: boolean; onUnknown: (value: boolean) => void
  error?: string; hint: string; today: string; disabled?: boolean; onBlur?: () => void
}) {
  const [state, setState] = useState(() => ({ parts: splitDay(value), from: value }))
  const parts = state.from === value ? state.parts : splitDay(value)
  const age = !unknown && /^\d{4}-\d{2}-\d{2}$/.test(value) ? patientAge({ birth_date: value, age: null }, today) : ""
  const update = (key: keyof typeof parts, raw: string) => {
    const next = { ...parts, [key]: raw.replace(/\D/g, "").slice(0, key === "year" ? 4 : 2) }
    const joined = joinDay(next)
    setState({ parts: next, from: joined })
    onChange(joined)
  }
  const part = (key: keyof typeof parts, label: string, width: string) => {
    const partId = key === "day" ? id : `${id}-${key}`
    return (
      <div className="space-y-1">
        <label htmlFor={partId} className="block text-meta text-ink-muted">{label}</label>
        <input
          id={partId}
          className={cn("field-input tabular-nums", width)}
          inputMode="numeric"
          autoComplete="off"
          value={parts[key]}
          disabled={disabled || unknown}
          aria-invalid={error ? true : undefined}
          aria-describedby={describe(error && `${id}-error`, `${id}-ayuda`)}
          onChange={(e) => update(key, e.target.value)}
          onBlur={(e) => {
            if (!e.currentTarget.parentElement?.parentElement?.contains(e.relatedTarget as Node)) onBlur?.()
          }}
        />
      </div>
    )
  }
  return (
    <fieldset className="min-w-0 space-y-1.5">
      <legend className="text-body-sm font-semibold">Fecha de nacimiento</legend>
      <p id={`${id}-ayuda`} className="text-body-sm text-ink-muted">{hint}</p>
      <ErrorText id={`${id}-error`} message={error} />
      <div className="flex flex-wrap items-end gap-3">
        {part("day", "Día", "w-16")}
        {part("month", "Mes", "w-16")}
        {part("year", "Año", "w-24")}
        <p className="pb-2.5 text-body-sm font-semibold" aria-live="polite">
          {age && age !== "No informada" ? age : ""}
        </p>
      </div>
      <CheckField id={`${id}-unknown`} label="No la informa" checked={unknown} onChange={onUnknown} disabled={disabled} />
    </fieldset>
  )
}

function CountryField({
  id, label, value, onChange, multiple, error, hint, disabled, onBlur, optional, required,
}: {
  id: string; label: string; value: string[]; onChange: (codes: string[]) => void; multiple?: boolean; error?: string
  hint?: ReactNode; disabled?: boolean; onBlur?: () => void; optional?: boolean; required?: boolean
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-body-sm font-semibold">
        {label}
        {required && <Required />}
        {optional && <Optional />}
      </label>
      <ErrorText id={`${id}-error`} message={error} />
      <CountryPicker id={id} multiple={multiple} value={value} onChange={onChange} disabled={disabled} invalid={!!error} onBlur={onBlur} describedBy={hint ? `${id}-ayuda` : undefined} />
      {hint && <p id={`${id}-ayuda`} className="text-body-sm text-ink-muted">{hint}</p>}
    </div>
  )
}

function Section({ id, title, description, optional, children }: { id: string; title: string; description?: string; optional?: boolean; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="scroll-mt-16 space-y-4 border-t border-line pt-6 first:border-t-0 first:pt-0">
      <div className="space-y-0.5">
        <h3 id={`${id}-titulo`} className="text-block">
          {title}
          {optional && <Optional />}
        </h3>
        {description && <p className="text-body-sm text-ink-muted">{description}</p>}
      </div>
      {children}
    </section>
  )
}

export type PatientFieldsProps = {
  mode: PatientFormMode
  prefix: string
  value: Registration
  set: <K extends keyof Registration>(key: K, next: Registration[K]) => void
  errors: Record<string, string>
  today: string
  disabled?: boolean
  validate?: (key: keyof Registration) => void
  matches?: ReactNode
  complementary?: { value: string; onChange: (value: string) => void; error?: string }
  legacy?: { fullName?: string | null; country?: string | null; nationality?: string | null }
}

export function PatientFields({ mode, prefix, value, set, errors, today, disabled, validate, matches, complementary, legacy }: PatientFieldsProps) {
  const id = (key: string) => `${prefix}-${key}`
  const brief = mode === "brief"
  const blur = (key: keyof Registration) => () => validate?.(key)
  const contactOff = value.noContact
  const identity = (
    <>
      {legacy?.fullName && (
        <p className="rounded-control bg-surface-muted p-3 text-body-sm">
          Nombre completo del registro anterior: <strong className="font-semibold">{legacy.fullName}</strong>
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField id={id("firstName")} label="Nombre" required value={value.firstName} maxLength={150} error={errors.firstName} disabled={disabled} onBlur={blur("firstName")} onChange={(v) => set("firstName", v)} />
        <div className="space-y-1">
          <TextField id={id("lastName")} label="Apellido" required={!value.noLastName} value={value.noLastName ? "" : value.lastName} maxLength={150} error={errors.lastName} disabled={disabled || value.noLastName} onBlur={blur("lastName")} onChange={(v) => set("lastName", v)} />
          <CheckField id={id("noLastName")} label="No tiene apellido" checked={value.noLastName} disabled={disabled} onChange={(v) => set("noLastName", v)} />
        </div>
      </div>
      <div className="space-y-3">
        <ChoiceField
          id={id("documentType")}
          name={id("documentType")}
          legend="Documento"
          options={Object.entries(DOCUMENT_LABELS) as [Registration["documentType"], string][]}
          value={value.documentType}
          disabled={disabled || value.documentUnknown}
          hint={brief ? "Si no hay documento, la fecha de nacimiento es necesaria." : undefined}
          onChange={(v) => set("documentType", v)}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField id={id("dni")} label="Número" required={!brief && !value.documentUnknown} value={value.documentUnknown ? "" : value.dni} maxLength={50} inputMode={value.documentType === "dni" ? "numeric" : "text"} error={errors.dni} disabled={disabled || value.documentUnknown} onBlur={blur("dni")} onChange={(v) => set("dni", v)} />
          <CountryField id={id("documentCountry")} label="País emisor" required={brief ? !!value.dni.trim() && !value.documentUnknown : !value.documentUnknown} value={value.documentUnknown || !value.documentCountry ? [] : [value.documentCountry]} error={errors.documentCountry} disabled={disabled || value.documentUnknown} onBlur={blur("documentCountry")} onChange={(codes) => set("documentCountry", codes[0] || "")} />
        </div>
        <CheckField id={id("documentUnknown")} label="No tiene o no lo informa" checked={value.documentUnknown} disabled={disabled} onChange={(v) => set("documentUnknown", v)} />
        {value.documentUnknown && <p className="text-body-sm text-ink-muted">Se guarda como no informado. Desmarcá para recuperar lo escrito.</p>}
      </div>
      {matches}
      <BirthDateField
        id={id("birthDate")}
        value={value.birthDateUnknown ? "" : value.birthDate}
        unknown={value.birthDateUnknown}
        today={today}
        error={errors.birthDate}
        disabled={disabled}
        hint={brief ? "Necesaria si no hay documento. Por ejemplo: 25 / 3 / 1986." : "Por ejemplo: 25 / 3 / 1986."}
        onBlur={blur("birthDate")}
        onChange={(v) => set("birthDate", v)}
        onUnknown={(v) => set("birthDateUnknown", v)}
      />
      <ChoiceField
        id={id("gender")}
        name={id("gender")}
        legend="Género"
        options={Object.entries(GENDER_LABELS) as [Registration["gender"], string][]}
        value={value.gender}
        disabled={disabled}
        onChange={(v) => set("gender", v)}
      />
      {!brief && (
        <CountryField
          id={id("nationalities")}
          label="Nacionalidad"
          optional
          multiple
          value={value.nationalities}
          error={errors.nationalities}
          disabled={disabled}
          hint={legacy?.nationality && !value.nationalities.length ? `Podés elegir más de una. Registro anterior: ${legacy.nationality}.` : "Podés elegir más de una."}
          onChange={(codes) => set("nationalities", codes)}
        />
      )}
    </>
  )
  if (brief) return <div className="space-y-6">{identity}</div>
  return (
    <div className="space-y-6">
      <Section id={id(SECTIONS[0][0])} title="Identificación">
        {identity}
      </Section>
      <Section id={id(SECTIONS[1][0])} title="Contacto y domicilio" description="Un teléfono o un email, o marcá «Sin contacto disponible». El domicilio es opcional.">
        <ChoiceField
          id={id("contactOwner")}
          name={id("contactOwner")}
          legend="¿Con quién nos comunicamos?"
          options={[["patient", "Con el paciente"], ["responsible", "Con una persona responsable"]] as const}
          value={value.contactOwner}
          disabled={disabled || contactOff}
          onChange={(v) => set("contactOwner", v)}
        />
        {value.contactOwner === "responsible" && !contactOff && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id={id("responsibleName")} label="Nombre de la persona responsable" required value={value.responsibleName} maxLength={300} error={errors.responsibleName} disabled={disabled} onBlur={blur("responsibleName")} onChange={(v) => set("responsibleName", v)} />
            <TextField id={id("responsibleRelationship")} label="Vínculo con el paciente" required value={value.responsibleRelationship} maxLength={100} error={errors.responsibleRelationship} disabled={disabled} onBlur={blur("responsibleRelationship")} onChange={(v) => set("responsibleRelationship", v)} />
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <label htmlFor={id("phone")} className="block text-body-sm font-semibold">Teléfono</label>
            <ErrorText id={id("phoneCountry-error")} message={errors.phoneCountry} />
            <ErrorText id={id("phone-error")} message={errors.phone} />
            <div className="flex gap-2">
              <NativeSelect
                id={id("phoneCountry")}
                aria-label="Prefijo del país"
                className="w-28 shrink-0 sm:w-32"
                value={contactOff ? "" : value.phoneCountry}
                disabled={disabled || contactOff}
                aria-invalid={errors.phoneCountry ? true : undefined}
                aria-describedby={errors.phoneCountry ? id("phoneCountry-error") : undefined}
                onChange={(e) => set("phoneCountry", e.target.value)}
                onBlur={blur("phoneCountry")}
              >
                <option value="">Prefijo</option>
                {PHONE_COUNTRIES.map((code) => (
                  <option key={code} value={code}>
                    +{getCountryCallingCode(code)} {countryName(code)}
                  </option>
                ))}
              </NativeSelect>
              <input
                id={id("phone")}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                className="field-input min-w-0 tabular-nums"
                maxLength={50}
                value={contactOff ? "" : value.phone}
                disabled={disabled || contactOff}
                aria-invalid={errors.phone ? true : undefined}
                aria-describedby={errors.phone ? id("phone-error") : undefined}
                onChange={(e) => set("phone", e.target.value)}
                onBlur={blur("phone")}
              />
            </div>
          </div>
          <TextField id={id("email")} label="Email" type="email" inputMode="email" value={contactOff ? "" : value.email} maxLength={200} error={errors.email} disabled={disabled || contactOff} onBlur={blur("email")} onChange={(v) => set("email", v)} />
        </div>
        <div className="space-y-1">
          <CheckField id={id("noContact")} label="Sin contacto disponible" checked={value.noContact} disabled={disabled} onChange={(v) => set("noContact", v)} />
          <p className="text-body-sm text-ink-muted">
            {contactOff ? "Se guarda sin contacto. Desmarcá para recuperar lo escrito." : "Un formato válido no comprueba de quién es el teléfono o el email."}
          </p>
        </div>
        <h4 className="pt-2 text-meta uppercase tracking-wide text-ink-muted">Domicilio</h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <CountryField
            id={id("country")}
            label="País de residencia"
            value={value.country ? [value.country] : []}
            error={errors.country}
            disabled={disabled}
            hint={legacy?.country && !value.country ? `Registro anterior: ${legacy.country}.` : "Necesario si cargás un domicilio."}
            onBlur={blur("country")}
            onChange={(codes) => set("country", codes[0] || "")}
          />
          <TextField id={id("locality")} label="Localidad" value={value.locality} maxLength={150} error={errors.locality} disabled={disabled} onBlur={blur("locality")} onChange={(v) => set("locality", v)} />
        </div>
        <TextField id={id("address")} label="Dirección" value={value.address} maxLength={300} error={errors.address} disabled={disabled} onBlur={blur("address")} onChange={(v) => set("address", v)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField id={id("apartment")} label="Piso o departamento" optional value={value.apartment} maxLength={100} error={errors.apartment} disabled={disabled} onBlur={blur("apartment")} onChange={(v) => set("apartment", v)} />
          <TextField id={id("postalCode")} label="Código postal" optional value={value.postalCode} maxLength={20} error={errors.postalCode} disabled={disabled} onBlur={blur("postalCode")} onChange={(v) => set("postalCode", v)} className="sm:max-w-[12rem]" />
        </div>
      </Section>
      <Section id={id(SECTIONS[2][0])} title="Cobertura">
        <ChoiceField
          id={id("coverageStatus")}
          name={id("coverageStatus")}
          legend="Situación"
          required
          options={Object.entries(COVERAGE_LABELS) as [Exclude<Registration["coverageStatus"], "">, string][]}
          value={value.coverageStatus}
          error={errors.coverageStatus}
          disabled={disabled}
          onChange={(v) => set("coverageStatus", v)}
        />
        {value.coverageStatus === "with_coverage" && (
          <div className="space-y-1">
            <TextField id={id("coverage")} label="Obra social o prepaga" required={!value.coverageNameUnknown} value={value.coverageNameUnknown ? "" : value.coverage} maxLength={300} error={errors.coverage} disabled={disabled || value.coverageNameUnknown} onBlur={blur("coverage")} onChange={(v) => set("coverage", v)} />
            <CheckField id={id("coverageNameUnknown")} label="No sabe el nombre" checked={value.coverageNameUnknown} disabled={disabled} onChange={(v) => set("coverageNameUnknown", v)} />
          </div>
        )}
      </Section>
      {complementary && (
        <Section id={id(SECTIONS[3][0])} title="Información complementaria" optional>
          <div className="space-y-1.5">
            <label htmlFor={id("complementaryStudies")} className="block text-body-sm font-semibold">Estudios y otros datos administrativos</label>
            <ErrorText id={id("complementaryStudies-error")} message={complementary.error} />
            <Textarea
              id={id("complementaryStudies")}
              className="field-input min-h-24"
              maxLength={5000}
              value={complementary.value}
              disabled={disabled}
              aria-invalid={complementary.error ? true : undefined}
              aria-describedby={describe(complementary.error && id("complementaryStudies-error"), id("complementaryStudies-ayuda"))}
              onChange={(e) => complementary.onChange(e.target.value)}
            />
            <p id={id("complementaryStudies-ayuda")} className="text-body-sm text-ink-muted">
              Por ejemplo, estudios que trae. No se usa en el análisis de la consulta.
            </p>
          </div>
        </Section>
      )}
    </div>
  )
}

/** Índice de secciones fijo arriba del formulario; marca la sección visible. */
export function SectionNav({ prefix, container, withComplementary }: { prefix: string; container: RefObject<HTMLElement | null>; withComplementary: boolean }) {
  const sections = withComplementary ? SECTIONS : SECTIONS.slice(0, 3)
  const [active, setActive] = useState<string>(sections[0][0])
  useEffect(() => {
    const root = container.current
    if (!root) return
    const update = () => {
      const top = root.getBoundingClientRect().top + 72
      let current: string = sections[0][0]
      for (const [key] of sections) {
        const element = document.getElementById(`${prefix}-${key}`)
        if (element && element.getBoundingClientRect().top <= top) current = key
      }
      if (root.scrollTop + root.clientHeight >= root.scrollHeight - 4) current = sections.at(-1)![0]
      setActive(current)
    }
    root.addEventListener("scroll", update, { passive: true })
    return () => root.removeEventListener("scroll", update)
  }, [container, prefix, sections])
  return (
    <nav aria-label="Secciones del formulario" className="sticky top-0 z-10 -mx-5 -mt-5 mb-5 flex gap-1 overflow-x-auto border-b border-line bg-surface px-5 py-2 sm:-mx-6 sm:px-6">
      {sections.map(([key, label]) => (
        <a
          key={key}
          href={`#${prefix}-${key}`}
          aria-current={active === key ? "location" : undefined}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center rounded-control px-3 text-body-sm font-semibold",
            active === key ? "bg-brand-soft text-brand-ink" : "text-ink-muted hover:bg-surface-muted",
          )}
          onClick={(e) => {
            e.preventDefault()
            document.getElementById(`${prefix}-${key}`)?.scrollIntoView({ block: "start" })
            setActive(key)
          }}
        >
          {label}
        </a>
      ))}
    </nav>
  )
}

/** Resumen de errores arriba del formulario (WCAG 3.3.1): cada error enlaza a su campo. */
export function ErrorSummary({ prefix, errors, summaryRef }: { prefix: string; errors: Record<string, string>; summaryRef?: RefObject<HTMLDivElement | null> }) {
  const keys = Object.keys(errors).filter((key) => errors[key])
  if (!keys.length) return null
  keys.sort((a, b) => FIELD_ORDER.indexOf(a) - FIELD_ORDER.indexOf(b))
  return (
    <div ref={summaryRef} tabIndex={-1} role="alert" className="mb-5 space-y-2 rounded-control border-2 border-danger bg-danger-soft p-4 text-body-sm outline-none">
      <p className="font-semibold text-danger-ink">
        Revisá {keys.length === 1 ? "1 dato" : `${keys.length} datos`} para guardar
      </p>
      <ul className="list-disc space-y-1 pl-5">
        {keys.map((key) => (
          <li key={key}>
            <a
              href={`#${prefix}-${key}`}
              className="inline-block min-h-6 py-0.5 align-top font-semibold text-danger-ink underline underline-offset-2"
              onClick={(e) => {
                e.preventDefault()
                const field = document.getElementById(`${prefix}-${key}`)
                field?.scrollIntoView({ block: "center" })
                field?.focus({ preventScroll: true })
              }}
            >
              {friendlyError(errors[key])}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Documento ya registrado: muestra la ficha existente y deja la ficha separada como decisión explícita. */
export function MatchNotice({
  matches, value, today, useLabel = "Usar esta ficha", onUse, separate, onSeparate, disabled,
}: {
  matches: DocumentMatch[]; value: Registration; today: string; useLabel?: string; onUse: (id: string) => void
  separate: boolean; onSeparate: () => void; disabled?: boolean
}) {
  if (!matches.length) return null
  const documentText = patientDocument({ dni: normalizeDocument(value.dni), document_type: value.documentType, document_country: value.documentCountry })
  return (
    <div role="status" className="space-y-3 rounded-control border border-caution-border bg-caution-soft p-4 text-body-sm">
      <p className="flex items-start gap-2 font-semibold text-caution-ink">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {matches.length === 1 ? `Ya hay una ficha con ${documentText}` : `Ya hay ${matches.length} fichas con ${documentText}`}
      </p>
      <p>Verificá la identidad: un documento igual no implica que sea la misma persona.</p>
      <ul className="space-y-2">
        {matches.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-control bg-surface p-3">
            <PatientAvatar name={m.full_name} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold">{m.full_name || "Nombre no informado"}</p>
              <p className="tabular-nums text-ink-muted">
                {m.birth_date ? `${patientAge({ birth_date: m.birth_date, age: null }, today)} · Nació el ${dayInWords(m.birth_date)}` : "Fecha de nacimiento no informada"}
              </p>
            </div>
            <Button type="button" disabled={disabled} onClick={() => onUse(m.id)}>
              {useLabel}
            </Button>
          </li>
        ))}
      </ul>
      {separate ? (
        <p className="flex items-start gap-2 font-semibold">
          <Check className="mt-0.5 size-4 shrink-0 text-ok-ink" aria-hidden="true" />
          Ficha separada confirmada: se crea otra ficha con el mismo documento, sin unir historiales.
        </p>
      ) : (
        <p>
          Si es otra persona con el mismo documento, podés{" "}
          <button type="button" disabled={disabled} className="font-semibold text-brand-ink underline underline-offset-4" onClick={onSeparate}>
            crear una ficha separada
          </button>
          . Te vamos a pedir que lo confirmes.
        </p>
      )}
    </div>
  )
}

/** Comprobación de documento repetido mientras se escribe (la misma regla que al guardar). */
function matchRequest(value: Registration) {
  const doc = documentSchema.safeParse(
    registrationPayload({
      ...initialRegistration,
      documentType: value.documentType,
      documentCountry: value.documentCountry,
      dni: value.dni,
      documentUnknown: value.documentUnknown,
    }),
  )
  return doc.success && !doc.data.documentUnknown ? doc.data : null
}

export function useDocumentMatches(value: Registration) {
  const [matches, setMatches] = useState<DocumentMatch[]>([])
  const [confirmed, setConfirmed] = useState<string[]>([])
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState("")
  const [revision, setRevision] = useState(0)
  const sequence = useRef(0)
  const key = JSON.stringify([value.dni, value.documentType, value.documentCountry, value.documentUnknown])
  const [lastKey, setLastKey] = useState(key)
  if (key !== lastKey) {
    setLastKey(key)
    setMatches([])
    setConfirmed([])
    setError("")
    setChecking(!!matchRequest(value))
  }
  useEffect(() => {
    const current = ++sequence.current
    const controller = new AbortController()
    const body = matchRequest(value)
    if (!body) return
    const timer = setTimeout(async () => {
      setChecking(true)
      try {
        const r = await fetch("/api/patients/matches", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        })
        if (!r.ok) throw new Error()
        const data = await r.json()
        if (current === sequence.current) setMatches(data.matches)
      } catch {
        if (!controller.signal.aborted && current === sequence.current)
          setError("No pudimos comprobar si el documento ya está registrado.")
      } finally {
        if (current === sequence.current) setChecking(false)
      }
    }, 450)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // La clave resume los campos del documento; el resto del formulario no relanza la comprobación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision])
  return {
    matches,
    setMatches,
    confirmed,
    confirmAll: () => setConfirmed(matches.map((m) => m.id)),
    unresolved: matches.some((m) => !confirmed.includes(m.id)),
    checking,
    error,
    retry: () => {
      setError("")
      setRevision((n) => n + 1)
    },
  }
}

export function MatchCheckStatus({ checking, error, onRetry }: { checking: boolean; error: string; onRetry: () => void }) {
  if (error)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-danger-border bg-danger-soft px-4 py-3 text-body-sm text-danger-ink">
        <p className="min-w-0 flex-1 font-medium">{error} Reintentá antes de guardar.</p>
        <Button type="button" variant="outline" onClick={onRetry}>Reintentar</Button>
      </div>
    )
  return checking ? <p role="status" className="text-body-sm text-ink-muted">Comprobando si el documento ya está registrado…</p> : null
}

/** Día del dispositivo para calcular la edad mientras se escribe. */
export const deviceDay = () => new Date().toLocaleDateString("sv-SE")

/** Marco común de los diálogos de paciente: pantalla completa en celulares, centrado desde 640 px. */
export function PatientDialog({
  title, description, wide = false, busy = false, onRequestClose, onOpenAutoFocus, onCloseAutoFocus, bodyRef, footer, children, readOnly = false,
}: {
  title: ReactNode; description?: ReactNode; wide?: boolean; busy?: boolean; onRequestClose: () => void; readOnly?: boolean
  onOpenAutoFocus?: (event: Event) => void; onCloseAutoFocus?: (event: Event) => void
  bodyRef?: RefObject<HTMLDivElement | null>; footer: ReactNode; children: ReactNode
}) {
  useVisibleViewport()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onRequestClose()
      }}
    >
      <DialogContent
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault()
        }}
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
        className={cn(
          "top-[var(--patient-viewport-top,0px)] flex h-[var(--patient-viewport-height,100dvh)] max-h-[var(--patient-viewport-height,100dvh)] w-full max-w-none translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-surface p-0 sm:top-[50%] sm:h-auto sm:max-h-[min(900px,calc(var(--patient-viewport-height,100dvh)-4rem))] sm:w-[calc(100%-2rem)] sm:translate-y-[-50%] sm:rounded-card sm:border",
          wide ? "sm:max-w-[760px]" : "sm:max-w-[520px]",
        )}
      >
        <div className="shrink-0 border-b border-line px-5 py-4 pr-14 sm:px-6 sm:pr-14">
          <DialogTitle className="text-section leading-tight tracking-normal">{title}</DialogTitle>
          {description ? (
            <DialogDescription className="mt-1 text-body-sm text-ink-muted">{description}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">Datos del paciente</DialogDescription>
          )}
        </div>
        {/* En lectura no hay controles: el área desplazable recibe foco para recorrerla con el teclado. */}
        <div
          ref={bodyRef}
          tabIndex={readOnly ? 0 : undefined}
          role={readOnly ? "region" : undefined}
          aria-label={readOnly ? "Datos del paciente" : undefined}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand sm:px-6"
        >
          {children}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-surface px-5 py-4 sm:px-6">
          {footer}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Primer error de una validación de Zod por campo (el primero de cada campo gana). */
export function firstErrors(issues: { path: (string | number)[]; message: string }[]) {
  const errors: Record<string, string> = {}
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "")
    if (key && !errors[key]) errors[key] = issue.message
  }
  return errors
}
