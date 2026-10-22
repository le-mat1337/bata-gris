"use client"
import { useRef, useState } from "react"
import Link from "next/link"
import { documentLabel, contactOwnerLabel } from "@/lib/patients/presentation"
import { countryName } from "@/lib/patients/countries"
import { useRouter } from "next/navigation"
import { PatientBasicForm } from "@/components/consultations/patient-basic-form"
import { useWorkProtection } from "@/components/consultations/work-protection"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { patientInputSchema } from "@/lib/patients/schema"
import type { ConsultationPatient, NewConsultationPatientInput } from "@/lib/consultations/types"
import { RegistryList } from "./registry-list"
import { useViewCache, useConsultationCache } from "./list-memory"
import { confirmAction } from "@/components/ui/confirm-dialog"

export type PatientRecord = ConsultationPatient & { admin_version: number }
const fields = {
  firstName: "first_name",
  lastName: "last_name",
  fullName: "full_name",
  dni: "dni",
  birthDate: "birth_date",
  gender: "gender",
  nationality: "nationality",
  address: "address",
  locality: "locality",
  country: "country",
  postalCode: "postal_code",
  phone: "phone",
  email: "email",
  coverage: "coverage",
  coverageStatus: "coverage_status",
  complementaryStudies: "complementary_studies",
} as const
function toInput(p?: PatientRecord): NewConsultationPatientInput {
  return p
    ? Object.fromEntries(Object.entries(fields).map(([key, column]) => [key, p[column] ?? undefined]))
    : {}
}
export function PatientEditor({ patient }: { patient?: PatientRecord }) {
  const router = useRouter()
  const [initial, setInitial] = useState(() => toInput(patient))
  const [value, setValue] = useState(initial)
  const [editing, setEditing] = useState(!patient)
  const [busy, setBusy] = useState(false)
  const [starting, setStarting] = useState(false)
  const lock = useRef(false)
  const [error, setError] = useState("")
  const [uncertain, setUncertain] = useState(false)
  const [code, setCode] = useState("")
  const [saved, setSaved] = useState(false)
  const [version, setVersion] = useState(patient?.admin_version)
  const dirty = JSON.stringify(initial) !== JSON.stringify(value)
  useWorkProtection(editing && !saved && (dirty || busy))
  async function save(confirmDocumentMatch = false) {
    if (lock.current || uncertain || code === "version_conflict") return
    const parsed = patientInputSchema.safeParse(value)
    if (!parsed.success) {
      setError("Revisá la fecha, el email y la longitud de los campos.")
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      return
    }
    lock.current = true
    setBusy(true)
    setError("")
    setCode("")
    const changes = Object.fromEntries(
      Object.keys(fields)
        .filter((k) => value[k as keyof typeof fields] !== initial[k as keyof typeof fields])
        .map((k) => [k, value[k as keyof typeof fields] ?? ""]),
    )
    let rejected = false
    try {
      const response = await fetch(patient ? `/api/patients/${patient.id}` : "/api/patients", {
        method: patient ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          patient ? { data: changes, version, confirmDocumentMatch } : { data: value, confirmDocumentMatch },
        ),
        signal: AbortSignal.timeout(20000),
      })
      const data = await response.json()
      if (!response.ok) {
        rejected = [400, 401, 403, 404, 409].includes(response.status)
        setCode(data.code || "")
        throw new Error(data.error || "No se pudo guardar")
      }
      if (
        patient
          ? data.patient?.id !== patient.id || !Number.isInteger(data.patient?.admin_version)
          : typeof data.patientId !== "string"
      )
        throw new Error("Respuesta incompleta")
      setSaved(true)
      if (patient) {
        setInitial(toInput(data.patient))
        setValue(toInput(data.patient))
        setVersion(data.patient.admin_version)
        setEditing(false)
        router.refresh()
      } else router.replace(`/patients/${data.patientId}`)
    } catch (e) {
      if (!rejected) {
        setUncertain(true)
        setError("Respuesta incierta. Revisá la versión guardada antes de repetir el alta o la edición.")
      } else {
        setError(e instanceof Error ? e.message : "No se pudo guardar la ficha.")
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  // El control de alta ocupa la misma posición en ambos modos para conservar su bloqueo ante incertidumbre.
  if (!editing)
    return (
      <div className="space-y-4">
        {patient && <StartPatientConsultation patientId={patient.id} onPendingChange={setStarting} />}
        <details className="rounded-xl border bg-card p-4">
          <summary className="min-h-11 cursor-pointer font-semibold">Ficha administrativa</summary>
          <dl className="grid gap-4 pt-4 sm:grid-cols-2">
            {Object.entries({
              Nombre: value.firstName,
              Apellido: value.lastName,
              "Nombre completo": value.fullName,
              Documento: documentLabel(patient || {}),
              "Titular del contacto": patient ? contactOwnerLabel(patient) : undefined,
              "Piso / departamento": patient?.apartment,
              "Nombre único": patient?.no_last_name ? "Sin apellido" : undefined,
              Nacimiento: value.birthDate,
              Género: {
                female: "Femenino",
                male: "Masculino",
                non_binary: "No binario",
                other: "Otro",
                unknown: "No informado",
              }[value.gender || "unknown"],
              Nacionalidad: patient?.nationalities?.length
                ? patient.nationalities.map(countryName).join(", ")
                : value.nationality,
              Domicilio: value.address,
              Localidad: value.locality,
              País: countryName(value.country),
              "Código postal": value.postalCode,
              Teléfono: value.phone,
              Email: value.email,
              "Estado de cobertura": {
                with_coverage: "Con cobertura",
                without_coverage: "Sin cobertura",
                unknown: "No informada",
              }[value.coverageStatus || "unknown"],
              Cobertura: value.coverage,
              "Estudios complementarios": value.complementaryStudies,
            }).map(([label, content]) => (
              <div className="min-w-0 break-words" key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="whitespace-pre-wrap">{content || "No informado"}</dd>
              </div>
            ))}
          </dl>
        </details>
        {saved && <p role="status">Ficha guardada.</p>}
        <Button
          variant="outline"
          tone="patient"
          disabled={starting}
          onClick={() => {
            setEditing(true)
            setSaved(false)
          }}
        >
          Editar ficha
        </Button>
      </div>
    )
  return (
    <div className="space-y-4">
      {patient && <StartPatientConsultation patientId={patient.id} disabled onPendingChange={setStarting} />}
      {patient && (
        <p className="text-sm text-muted-foreground">
          Guardá o cancelá la edición de la ficha antes de iniciar una consulta.
        </p>
      )}
      <p>
        Guardar la ficha es una acción administrativa explícita. No cambia el paciente de consultas
        existentes.
      </p>
      {value.fullName && !value.firstName && !value.lastName && (
        <div>
          <Label htmlFor="legacy-full-name">Nombre completo (registro anterior)</Label>
          <Input
            id="legacy-full-name"
            disabled={busy}
            value={value.fullName}
            onChange={(e) => setValue({ ...value, fullName: e.target.value })}
          />
        </div>
      )}
      <PatientBasicForm value={value} onChange={setValue} disabled={busy} />
      {uncertain && (
        <p>
          {patient ? (
            "La edición pudo completarse. Revisá la versión guardada antes de volver a guardar."
          ) : (
            <>
              El alta pudo completarse.{" "}
              <Link className="underline" href="/patients">
                Revisá Pacientes
              </Link>{" "}
              antes de iniciar otra ficha.
            </>
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {code === "document_match" && (
        <RegistryList key={value.dni} kind="patients" initialQuery={value.dni} scope="edit-matches" />
      )}
      {code === "document_match" && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            if (
              await confirmAction({
                title: "¿Guardar esta ficha separada con el mismo documento?",
                description: "No se fusionarán registros ni historiales. Verificá la identidad antes de confirmar.",
                confirmLabel: "Guardar ficha separada",
              })
            )
              void save(true)
          }}
        >
          {patient
            ? "Confirmar documento coincidente en esta ficha"
            : "Crear ficha separada con este documento"}
        </Button>
      )}
      {patient && (code === "version_conflict" || uncertain) && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            if (lock.current) return
            const ok = await confirmAction({ title: "¿Descartar tus cambios locales y cargar la ficha guardada?", confirmLabel: "Cargar ficha guardada", tone: "danger" })
            if (!ok || lock.current) return
            lock.current = true
            setBusy(true)
            try {
              const r = await fetch(`/api/patients/${patient.id}`, {
                cache: "no-store",
                signal: AbortSignal.timeout(20000),
              })
              if (!r.ok) throw new Error("Ficha no disponible")
              const data = await r.json()
              if (data.patient?.id !== patient.id || !Number.isInteger(data.patient?.admin_version))
                throw new Error("Respuesta incompleta")
              setInitial(toInput(data.patient))
              setValue(toInput(data.patient))
              setVersion(data.patient.admin_version)
              setCode("")
              setError("")
              setUncertain(false)
            } catch {
              setError(
                "No se pudo cargar la ficha. Tus cambios siguen aquí. Reintentá cuando tengas conexión.",
              )
            } finally {
              lock.current = false
              setBusy(false)
            }
          }}
        >
          Revisar versión guardada
        </Button>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          tone="success"
          disabled={busy || uncertain || (!!patient && !dirty) || code === "version_conflict"}
          onClick={() => save()}
        >
          {busy ? "Guardando…" : "Guardar ficha"}
        </Button>
        {patient && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              if (dirty && !(await confirmAction({ title: "¿Descartar los cambios de la ficha?", confirmLabel: "Descartar cambios", tone: "danger" }))) return
              setValue(initial)
              setEditing(false)
              setError("")
            }}
          >
            Cancelar edición
          </Button>
        )}
      </div>
    </div>
  )
}
export function StartPatientConsultation({
  patientId,
  disabled = false,
  onPendingChange,
  compact = false,
  label,
}: {
  patientId: string
  disabled?: boolean
  compact?: boolean
  label?: string
  onPendingChange?: (pending: boolean) => void
}) {
  const router = useRouter()
  const viewCache = useViewCache()
  const consultationCache = useConsultationCache()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useWorkProtection(busy && !error)
  const lock = useRef(false)
  const operation = useRef<string | null>(null)
  async function start() {
    if (lock.current || disabled) return
    lock.current = true
    operation.current ??= crypto.randomUUID()
    setBusy(true)
    // A lost response can still mean the consultation was created.
    for (const entry of viewCache.values()) entry.updatedAt = 0
    for (const entry of consultationCache?.values() || []) entry.updatedAt = 0
    onPendingChange?.(true)
    try {
      const r = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: operation.current, patientId }),
        signal: AbortSignal.timeout(20000),
      })
      const data = await r.json()
      if (!r.ok || typeof data?.consultationId !== "string" || !data.consultationId) throw new Error()
      router.push(`/consultations/${data.consultationId}`)
    } catch {
      lock.current = false
      setBusy(false)
      onPendingChange?.(false)
      setError(
        "No se pudo comprobar el inicio. Reintentá: se comprobará el mismo intento sin duplicar la consulta.",
      )
    }
    // El reintento reutiliza la operación para reconciliar una respuesta incierta.
  }
  return (
    <div>
      <Button tone="brand" variant={compact ? "secondary" : "default"} disabled={busy || disabled} onClick={start}>
        {label ?? (compact ? "Iniciar consulta" : "Nueva consulta con este paciente")}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
