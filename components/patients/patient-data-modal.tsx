"use client"
import { useEffect, useRef, useState } from "react"
import { PatientAvatar } from "./quick-patient"
import * as Tabs from "@radix-ui/react-tabs"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { CountryPicker } from "./country-picker"
import { countryName, isCountry } from "@/lib/patients/countries"
import { getCountries, getCountryCallingCode } from "libphonenumber-js"
import { registrationPayload, STEP_FIELDS, type Registration } from "@/lib/patients/registration"
import {
  detailsInput,
  validateDetails,
  DETAIL_TABS,
  type PatientDetails,
} from "@/lib/patients/details"
import { documentLabel } from "@/lib/patients/presentation"
import { patientAge } from "@/lib/patients/directory"
import { useWorkProtection } from "@/components/consultations/work-protection"
import { confirmAction } from "@/components/ui/confirm-dialog"

const labels: Record<keyof Registration, string> = {
  firstName: "Nombre",
  lastName: "Apellido",
  noLastName: "Sin apellido",
  documentType: "Tipo de documento",
  documentCountry: "País emisor",
  dni: "Número de documento",
  documentUnknown: "Documento no informado",
  birthDate: "Fecha de nacimiento",
  birthDateUnknown: "Fecha no informada",
  gender: "Género",
  nationalities: "Nacionalidades",
  phoneCountry: "País / prefijo del teléfono",
  phone: "Teléfono",
  email: "Email",
  noContact: "Sin contacto disponible",
  contactOwner: "Titular del contacto",
  responsibleName: "Nombre del responsable",
  responsibleRelationship: "Vínculo con el paciente",
  country: "País de residencia",
  locality: "Localidad",
  address: "Dirección",
  apartment: "Piso / departamento",
  postalCode: "Código postal",
  coverageStatus: "Situación de cobertura",
  coverage: "Obra social / prepaga",
  coverageNameUnknown: "Nombre de cobertura no informado",
}
const visibleFields: (keyof Registration)[][] = [
  [
    "firstName",
    "lastName",
    "documentType",
    "dni",
    "documentCountry",
    "birthDate",
    "gender",
    "nationalities",
  ],
  ["phone", "email", "contactOwner", "responsibleName", "responsibleRelationship"],
  ["coverageStatus", "coverage"],
]
const flags: Partial<Record<keyof Registration, keyof Registration>> = {
  lastName: "noLastName",
  dni: "documentUnknown",
  birthDate: "birthDateUnknown",
  email: "noContact",
  coverage: "coverageNameUnknown",
}
const options: Partial<Record<keyof Registration, Record<string, string>>> = {
  documentType: { dni: "DNI", passport: "Pasaporte", other: "Otro documento" },
  gender: {
    female: "Femenino",
    male: "Masculino",
    non_binary: "No binario",
    other: "Otro",
    unknown: "No informado",
  },
  contactOwner: { patient: "Paciente", responsible: "Responsable" },
  coverageStatus: {
    with_coverage: "Con cobertura",
    without_coverage: "Sin cobertura",
    unknown: "No informada",
  },
}
export function PatientDataModal({
  id,
  mode,
  day,
  onClose,
  onSaved,
  returnFocus,
  administrativeOnly = false,
}: {
  administrativeOnly?: boolean
  id: string
  mode: "read" | "edit"
  day: string
  onClose: () => void
  onSaved: (p: PatientDetails) => void
  returnFocus: () => void
}) {
  const [patient, setPatient] = useState<PatientDetails | null>(null)
  const [value, setValue] = useState<Registration | null>(null)
  const [studies, setStudies] = useState("")
  const [editing, setEditing] = useState(mode === "edit")
  const [tab, setTab] = useState("0")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState("")
  const [code, setCode] = useState("")
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const lock = useRef(false)
  const title = useRef<HTMLHeadingElement>(null)
  const original = patient ? detailsInput(patient) : null
  const dirty =
    !!value &&
    !!original &&
    (JSON.stringify(value) !== JSON.stringify(original) ||
      studies !== (patient?.complementary_studies || ""))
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
  async function leave(cancel = false) {
    if (lock.current) return
    if (editing && dirty && !(await confirmAction({ title: "¿Descartar los cambios sin guardar?", confirmLabel: "Descartar cambios", tone: "danger" }))) return
    if (lock.current) return
    if (cancel && original) {
      setValue(original)
      setStudies(patient?.complementary_studies || "")
      setEditing(false)
      setErrors({})
      setError("")
      setCode("")
    } else onClose()
  }
  async function save(confirmDocumentMatch = false) {
    if (lock.current || !value || !patient || !original) return
    const payload = registrationPayload(value)
    const issues = validateDetails(payload, original)
    if (studies.length > 5000) issues.complementaryStudies = "Usá hasta 5000 caracteres"
    setErrors(issues)
    if (Object.keys(issues).length) {
      reveal(issues)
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
          registration: payload,
          complementaryStudies: studies,
          version: patient.admin_version,
          confirmDocumentMatch,
        }),
        signal: AbortSignal.timeout(20000),
      })
      const data = await r.json()
      if (!r.ok) {
        setCode(data.code || "")
        if (data.errors) {
          setErrors(data.errors)
          reveal(data.errors)
        }
        throw new Error(
          data.error || "No se pudo guardar. Tus cambios siguen aquí; podés reintentar.",
        )
      }
      if (data.patient?.id !== id || !Number.isInteger(data.patient.admin_version))
        throw new Error("No se pudo confirmar el guardado. Reintentá para comprobar la versión.")
      setPatient(data.patient)
      setValue(detailsInput(data.patient))
      setStudies(data.patient.complementary_studies || "")
      setEditing(false)
      setSaved(true)
      setCode("")
      onSaved(data.patient)
    } catch (e) {
      setError(
        e instanceof Error && e.name !== "TypeError" && e.name !== "TimeoutError"
          ? e.message
          : "No se pudo confirmar el guardado. Tus cambios siguen aquí; reintentá.",
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  function reveal(issues: Record<string, string>) {
    const key = Object.keys(issues)[0]
    const index = STEP_FIELDS.findIndex((f) => f.includes(key as keyof Registration))
    setTab(String(index < 0 ? 0 : index))
    setTimeout(() => document.getElementById(`detail-${key}`)?.focus(), 0)
  }
  function field(key: keyof Registration) {
    if (!value || !patient) return null
    if (
      ["responsibleName", "responsibleRelationship"].includes(key) &&
      value.contactOwner !== "responsible"
    )
      return null
    const raw = value[key]
    const flag = flags[key]
    const id = `detail-${key}`
    const country = ["country", "documentCountry", "nationalities"].includes(key)
    const disabled =
      (value.documentUnknown && ["dni", "documentCountry", "documentType"].includes(key)) ||
      (value.noLastName && key === "lastName") ||
      (value.birthDateUnknown && key === "birthDate") ||
      (value.noContact &&
        [
          "phone",
          "phoneCountry",
          "email",
          "contactOwner",
          "responsibleName",
          "responsibleRelationship",
        ].includes(key)) ||
      (value.contactOwner !== "responsible" &&
        ["responsibleName", "responsibleRelationship"].includes(key)) ||
      ((value.coverageStatus !== "with_coverage" || value.coverageNameUnknown) &&
        key === "coverage")
    const set = (next: Registration[typeof key]) => {
      setValue((v) => v && { ...v, [key]: next })
      setErrors((e) => ({ ...e, [key]: "" }))
      setSaved(false)
    }
    let text =
      typeof raw === "boolean"
        ? raw
          ? "Sí"
          : "No"
        : Array.isArray(raw)
          ? raw.map(countryName).join(", ")
          : options[key]?.[raw] || (country ? countryName(raw) : raw)
    if (key === "country" && !raw) text = patient.country || ""
    if (key === "nationalities" && !value.nationalities.length) text = patient.nationality || ""
    if (key === "birthDate" && raw) text = String(raw).split("-").reverse().join("/")
    const props = {
      id,
      "aria-invalid": !!errors[key],
      "aria-describedby": errors[key] ? `${id}-error` : undefined,
      disabled: busy || disabled,
    }
    return (
      <div key={key} className="min-w-0">
        <label
          htmlFor={editing ? id : undefined}
          className="mb-1.5 block text-sm text-muted-foreground"
        >
          {labels[key]}
        </label>
        {!editing ? (
          <p className="min-h-10 whitespace-pre-wrap break-words">{text || "No informado"}</p>
        ) : typeof raw === "boolean" ? (
          <input
            {...props}
            type="checkbox"
            className="size-5"
            checked={raw}
            onChange={(e) => set(e.target.checked)}
          />
        ) : key === "phone" ? (
          <div>
            <div className="flex gap-2">
              <select
                id="detail-phoneCountry"
                aria-label="País / prefijo del teléfono"
                aria-invalid={!!errors.phoneCountry}
                aria-describedby={errors.phoneCountry ? "detail-phoneCountry-error" : undefined}
                disabled={busy || value.noContact}
                className="min-h-11 w-28 shrink-0 rounded-md border bg-white px-2 text-sm"
                value={value.phoneCountry}
                onChange={(e) => setValue((v) => v && { ...v, phoneCountry: e.target.value })}
              >
                <option value="">Prefijo</option>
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
                {...props}
                type="tel"
                className="min-w-0"
                value={value.phone}
                onChange={(e) => set(e.target.value)}
              />
            </div>
            {errors.phoneCountry && (
              <p
                id="detail-phoneCountry-error"
                role="alert"
                className="mt-1 text-xs text-destructive"
              >
                {errors.phoneCountry}
              </p>
            )}
          </div>
        ) : country ? (
          <CountryPicker
            id={id}
            multiple={key === "nationalities"}
            value={Array.isArray(raw) ? raw : raw ? [String(raw)] : []}
            onChange={(codes) => set(key === "nationalities" ? codes : codes[0] || "")}
            disabled={busy || disabled}
            invalid={!!errors[key]}
          />
        ) : options[key] || key === "phoneCountry" ? (
          <select
            {...props}
            className="min-h-11 w-full rounded-md border bg-white px-2 text-sm"
            value={String(raw)}
            onChange={(e) => set(e.target.value)}
          >
            {key === "phoneCountry" ? (
              <>
                <option value="">No informado</option>
                {getCountries()
                  .filter(isCountry)
                  .sort((a, b) => countryName(a).localeCompare(countryName(b), "es"))
                  .map((c) => (
                    <option key={c} value={c}>
                      {countryName(c)} +{getCountryCallingCode(c)}
                    </option>
                  ))}
              </>
            ) : (
              Object.entries(options[key]!).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))
            )}
          </select>
        ) : (
          <Input
            {...props}
            type={key === "birthDate" ? "date" : key === "email" ? "email" : "text"}
            value={String(raw)}
            onChange={(e) => set(e.target.value)}
          />
        )}
        {editing && flag && (
          <label className="mt-1 flex min-h-9 items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              disabled={busy}
              checked={!!value[flag]}
              onChange={(e) => setValue((v) => v && { ...v, [flag]: e.target.checked })}
            />
            {labels[flag]}
          </label>
        )}
        {errors[key] && (
          <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-destructive">
            {errors[key]}
          </p>
        )}
      </div>
    )
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) leave()
      }}
    >
      <DialogContent
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          title.current?.focus()
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          returnFocus()
        }}
        className="tone-patient flex h-[100dvh] max-h-[100dvh] max-w-none flex-col gap-0 overflow-hidden bg-white p-0 sm:h-auto sm:max-h-[90dvh] sm:max-w-3xl [&>button]:hidden"
      >
        <header className="panel-heading shrink-0 px-5 pb-3 pt-6 sm:px-7">
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-3 top-3"
            aria-label="Cerrar modal"
            onClick={() => {
              leave()
            }}
            disabled={busy}
          >
            ×
          </Button>
          <DialogTitle ref={title} tabIndex={-1} className="pr-7 text-2xl">
            Datos del paciente
          </DialogTitle>
          <DialogDescription className="sr-only">
            Consultá o editá la ficha en pestañas.
          </DialogDescription>
          {patient && (
            <div className="my-4 flex items-center gap-4">
              <PatientAvatar name={patient.full_name} />
              <div className="min-w-0 break-words">
                <p className="text-xl font-semibold">
                  {patient.full_name || "Nombre no informado"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {patientAge(patient, day)} · {documentLabel(patient)}
                </p>
              </div>
            </div>
          )}
          {editing && <p className="text-sm text-primary">Editando datos</p>}
        </header>
        {value && (
          <Tabs.Root value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
            <Tabs.List
              className="mx-5 grid shrink-0 grid-cols-3 border-b"
              aria-label="Secciones de datos del paciente"
            >
              {DETAIL_TABS.map((label, i) => (
                <Tabs.Trigger
                  key={label}
                  value={String(i)}
                  className="min-h-12 border-b-2 border-transparent px-1 text-sm data-[state=active]:bg-brand-soft data-[state=active]:font-semibold data-[state=active]:border-brand data-[state=active]:text-brand-ink"
                >
                  {label}
                  {(STEP_FIELDS[i].some((k) => errors[k]) ||
                    (i === 0 && errors.complementaryStudies)) && (
                    <span className="text-destructive"> · Error</span>
                  )}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            <div className="min-h-0 overflow-y-auto overscroll-contain p-5 sm:px-7">
              {DETAIL_TABS.map((label, i) => (
                <Tabs.Content key={label} value={String(i)} className="space-y-5">
                  <h2 className="text-lg font-semibold">{i === 1 ? "Contacto" : label}</h2>
                  {i === 0 && patient?.full_name && !patient.first_name && (
                    <p>Nombre completo del registro anterior: {patient.full_name}</p>
                  )}
                  <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                    {visibleFields[i].map(field)}
                  </div>
                  {i === 1 && (
                    <>
                      <h2 className="border-t pt-4 text-lg font-semibold">Domicilio</h2>
                      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                        {(
                          ["country", "locality", "address", "apartment", "postalCode"] as const
                        ).map(field)}
                      </div>
                    </>
                  )}
                  {i === 0 && !administrativeOnly && (
                    <div>
                      <label
                        htmlFor="detail-complementaryStudies"
                        className="mb-2 block text-sm text-muted-foreground"
                      >
                        Información complementaria / estudios registrados
                      </label>
                      {editing ? (
                        <textarea
                          id="detail-complementaryStudies"
                          disabled={busy}
                          className="min-h-24 w-full rounded-md border p-3"
                          value={studies}
                          onChange={(e) => setStudies(e.target.value)}
                          aria-invalid={!!errors.complementaryStudies}
                        />
                      ) : (
                        <p className="whitespace-pre-wrap break-words">
                          {studies || "No informado"}
                        </p>
                      )}
                      {errors.complementaryStudies && (
                        <p role="alert">{errors.complementaryStudies}</p>
                      )}
                    </div>
                  )}
                </Tabs.Content>
              ))}
            </div>
          </Tabs.Root>
        )}
        {!value && !error && (
          <p role="status" className="p-5">
            Cargando datos…
          </p>
        )}
        {error && (
          <div className="px-5 py-2 text-sm">
            <p role="alert" className="text-destructive">
              {error}
            </p>
            {!value && (
              <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
                Reintentar
              </Button>
            )}
            {code === "document_match" && (
              <Button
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
                variant="outline"
                onClick={async () => {
                  if (
                    await confirmAction({
                      title: "¿Descartar lo ingresado y cargar la versión guardada?",
                      description: "La ficha cambió.",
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
          </div>
        )}
        {saved && (
          <p role="status" className="px-5 py-2 text-sm text-primary">
            Datos guardados.
          </p>
        )}
        <footer className="flex shrink-0 justify-between gap-3 border-t p-4">
          <Button variant="outline" disabled={busy} onClick={() => leave(editing)}>
            {editing ? "Cancelar edición" : "Cerrar"}
          </Button>
          {value &&
            (editing ? (
              <Button
                tone="success"
                disabled={busy || !dirty || code === "version_conflict"}
                onClick={() => save()}
              >
                {busy ? "Guardando…" : "Guardar cambios"}
              </Button>
            ) : (
              <Button
                tone="patient"
                onClick={() => {
                  setEditing(true)
                  setSaved(false)
                }}
              >
                Editar datos
              </Button>
            ))}
        </footer>
      </DialogContent>
    </Dialog>
  )
}
