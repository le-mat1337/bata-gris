"use client"
import { useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { PatientBasicForm } from "@/components/consultations/patient-basic-form"
import { useWorkProtection } from "@/components/consultations/work-protection"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { patientInputSchema } from "@/lib/patients/schema"
import type { ConsultationPatient, NewConsultationPatientInput } from "@/lib/consultations/types"
import { RegistryList } from "./registry-list"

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
  const lock = useRef(false)
  const [error, setError] = useState("")
  const [uncertain, setUncertain] = useState(false)
  const [code, setCode] = useState("")
  const [saved, setSaved] = useState(false)
  const [version, setVersion] = useState(patient?.admin_version)
  const dirty = JSON.stringify(initial) !== JSON.stringify(value)
  useWorkProtection(editing && !saved && (dirty || busy))
  async function save(confirmDocumentMatch = false) {
    if (lock.current) return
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
        if (response.status >= 500 && !patient) setUncertain(true)
        setCode(data.code || "")
        throw new Error(data.error || "No se pudo guardar")
      }
      setSaved(true)
      if (patient) {
        setInitial(toInput(data.patient))
        setValue(toInput(data.patient))
        setVersion(data.patient.admin_version)
        setEditing(false)
        router.refresh()
      } else router.replace(`/patients/${data.patientId}`)
    } catch (e) {
      if (!patient && e instanceof Error && ["TimeoutError", "TypeError", "AbortError"].includes(e.name))
        setUncertain(true)
      setError(
        e instanceof Error && !["TimeoutError", "TypeError"].includes(e.name)
          ? e.message
          : "Respuesta incierta. Revisá Pacientes antes de repetir el alta o la edición.",
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  if (!editing)
    return (
      <div className="space-y-4">
        <details className="rounded-xl border bg-card p-4">
          <summary className="min-h-11 cursor-pointer font-semibold">Ficha administrativa</summary>
          <dl className="grid gap-4 pt-4 sm:grid-cols-2">
            {Object.entries({
              Nombre: value.firstName,
              Apellido: value.lastName,
              "Nombre completo": value.fullName,
              DNI: value.dni,
              Nacimiento: value.birthDate,
              Género: {
                female: "Femenino",
                male: "Masculino",
                non_binary: "No binario",
                other: "Otro",
                unknown: "No informado",
              }[value.gender || "unknown"],
              Nacionalidad: value.nationality,
              Domicilio: value.address,
              Localidad: value.locality,
              País: value.country,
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
      <p>
        Guardar la ficha es una acción administrativa explícita. No cambia el paciente de consultas
        existentes.
      </p>
      {value.fullName && !value.firstName && !value.lastName && (
        <div>
          <Label htmlFor="legacy-full-name">Nombre completo (registro anterior)</Label>
          <Input
            id="legacy-full-name"
            value={value.fullName}
            onChange={(e) => setValue({ ...value, fullName: e.target.value })}
          />
        </div>
      )}
      <PatientBasicForm value={value} onChange={setValue} disabled={busy} />
      {uncertain && (
        <p>
          El alta pudo completarse.{" "}
          <Link className="underline" href="/patients">
            Revisá Pacientes
          </Link>{" "}
          antes de iniciar otra ficha.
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
          onClick={() => {
            if (
              window.confirm(
                "¿Guardar esta ficha separada con el mismo DNI? No se fusionarán registros ni historiales. Verificá la identidad antes de confirmar.",
              )
            )
              void save(true)
          }}
        >
          {patient
            ? "Confirmar documento coincidente en esta ficha"
            : "Crear ficha separada con este documento"}
        </Button>
      )}
      {code === "version_conflict" && (
        <Button
          variant="outline"
          onClick={async () => {
            if (!window.confirm("¿Descartar tus cambios locales y cargar la ficha guardada?")) return
            const r = await fetch(`/api/patients/${patient!.id}`, { cache: "no-store" })
            if (!r.ok) {
              setError("No se pudo cargar la ficha. Tus cambios siguen aquí.")
              return
            }
            const data = await r.json()
            setInitial(toInput(data.patient))
            setValue(toInput(data.patient))
            setVersion(data.patient.admin_version)
            setCode("")
            setError("")
          }}
        >
          Revisar versión guardada
        </Button>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={busy || uncertain || (!!patient && !dirty) || code === "version_conflict"}
          onClick={() => save()}
        >
          {busy ? "Guardando…" : "Guardar ficha"}
        </Button>
        {patient && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (dirty && !window.confirm("¿Descartar los cambios de la ficha?")) return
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
export function StartPatientConsultation({ patientId }: { patientId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const lock = useRef(false)
  async function start() {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try {
      const r = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient: { kind: "existing", patientId } }),
        signal: AbortSignal.timeout(20000),
      })
      const data = await r.json()
      if (!r.ok) throw new Error()
      router.push(`/consultations/${data.consultationId}`)
    } catch {
      setError("No se pudo confirmar el alta. Revisá Consultas antes de repetir para evitar duplicados.")
    }
    // Ante respuesta incierta no reenvía; salida a Consultas disponible.
  }
  return (
    <div>
      <Button disabled={busy} onClick={start}>
        Nueva consulta con este paciente
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
