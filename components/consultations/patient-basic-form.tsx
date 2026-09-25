"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { User } from "lucide-react"
import { patientInputSchema } from "@/lib/patients/schema"
import { calculateAgeFromBirthDate } from "@/lib/consultations/patient"
import type {
  NewConsultationPatientInput,
  PatientCoverageStatus,
  PatientGender,
} from "@/lib/consultations/types"

/**
 * Ficha administrativa del paciente (Sesión 12). Todos los campos son
 * opcionales: la consulta puede crearse con paciente anónimo. La edad se
 * calcula en la UI desde la fecha de nacimiento (solo lectura).
 *
 * Esta PII administrativa se persiste en `patients` (protegida por RLS) pero
 * NUNCA se envía a OpenAI ni participa del análisis clínico de IA
 * (ver docs/SECURITY_AND_PRIVACY.md).
 */

const GENDER_OPTIONS: Array<{ value: PatientGender; label: string }> = [
  { value: "unknown", label: "No informado" },
  { value: "female", label: "Femenino" },
  { value: "male", label: "Masculino" },
  { value: "non_binary", label: "No binario" },
  { value: "other", label: "Otro" },
]

const COVERAGE_OPTIONS: Array<{ value: PatientCoverageStatus; label: string }> = [
  { value: "unknown", label: "No informada" },
  { value: "without_coverage", label: "Sin cobertura" },
  { value: "with_coverage", label: "Con cobertura" },
]

interface PatientBasicFormProps {
  value: NewConsultationPatientInput
  onChange: (value: NewConsultationPatientInput) => void
  disabled?: boolean
}

export function PatientBasicForm({ value, onChange, disabled = false }: PatientBasicFormProps) {
  const set = (field: keyof NewConsultationPatientInput, fieldValue: string) => {
    onChange({ ...value, [field]: fieldValue || undefined })
  }

  // Edad derivada de la fecha de nacimiento; null si vacía/inválida/futura.
  const computedAge = value.birthDate ? calculateAgeFromBirthDate(value.birthDate) : null
  const birthDateInvalid = Boolean(
    value.birthDate && value.birthDate.length > 0 && computedAge == null,
  )
  const emailInvalid = !patientInputSchema.shape.email.safeParse(value.email).success
  const coverageStatus = value.coverageStatus ?? "unknown"

  return (
    <div className="space-y-6">
      {/* ── Identificación ───────────────────────────────────────────── */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5 text-base">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-primary">
              <User className="h-4 w-4" />
            </span>
            Identificación
          </CardTitle>
          <CardDescription>
            Todos los datos son opcionales. Podés continuar sin identificar al paciente.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="patient-first-name">Nombre</Label>
            <Input
              id="patient-first-name"
              value={value.firstName ?? ""}
              onChange={(e) => set("firstName", e.target.value)}
              disabled={disabled}
              maxLength={150}
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-last-name">Apellido</Label>
            <Input
              id="patient-last-name"
              value={value.lastName ?? ""}
              onChange={(e) => set("lastName", e.target.value)}
              disabled={disabled}
              maxLength={150}
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-dni">Documento</Label>
            <Input
              id="patient-dni"
              value={value.dni ?? ""}
              onChange={(e) => set("dni", e.target.value)}
              disabled={disabled}
              maxLength={50}
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-birth-date">Fecha de nacimiento</Label>
            <Input
              id="patient-birth-date"
              type="date"
              value={value.birthDate ?? ""}
              onChange={(e) => set("birthDate", e.target.value)}
              disabled={disabled}
              max="9999-12-31"
              autoComplete="off"
              aria-invalid={birthDateInvalid}
              aria-describedby={birthDateInvalid ? "birth-date-error" : undefined}
            />
            {birthDateInvalid && (
              <p id="birth-date-error" className="text-sm text-red-700">
                Fecha de nacimiento inválida o futura.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-age">Edad (calculada)</Label>
            <Input
              id="patient-age"
              value={computedAge != null ? `${computedAge} años` : ""}
              placeholder="Sin fecha informada"
              readOnly
              disabled={disabled}
              tabIndex={-1}
              className="bg-slate-50 text-slate-600"
            />
          </div>
        </CardContent>
      </Card>

      <details className="rounded-xl border bg-card">
        <summary className="min-h-12 p-4 font-medium">
          Género y nacionalidad{" "}
          <span className="font-normal text-muted-foreground">· opcional</span>
        </summary>
        <div className="grid gap-4 p-4 pt-0 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="patient-gender">Género</Label>
            <Select
              value={value.gender ?? "unknown"}
              onValueChange={(v) => onChange({ ...value, gender: v as PatientGender })}
              disabled={disabled}
            >
              <SelectTrigger id="patient-gender">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GENDER_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="patient-nationality">Nacionalidad</Label>
            <Input
              id="patient-nationality"
              value={value.nationality ?? ""}
              onChange={(e) => set("nationality", e.target.value)}
              disabled={disabled}
              maxLength={100}
              autoComplete="off"
            />
          </div>
        </div>
      </details>

      {/* ── Contacto / domicilio ─────────────────────────────────────── */}
      <details className="rounded-xl border bg-card">
        <summary className="min-h-12 p-4 font-medium">
          Contacto y domicilio <span className="font-normal text-muted-foreground">· opcional</span>
        </summary>
        <div className="p-4 pt-0 grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="patient-address">Dirección</Label>
            <Input
              id="patient-address"
              value={value.address ?? ""}
              onChange={(e) => set("address", e.target.value)}
              disabled={disabled}
              maxLength={300}
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-locality">Localidad</Label>
            <Input
              id="patient-locality"
              value={value.locality ?? ""}
              onChange={(e) => set("locality", e.target.value)}
              disabled={disabled}
              maxLength={150}
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-country">País</Label>
            <Input
              id="patient-country"
              value={value.country ?? ""}
              onChange={(e) => set("country", e.target.value)}
              disabled={disabled}
              maxLength={100}
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-postal-code">Código postal</Label>
            <Input
              id="patient-postal-code"
              value={value.postalCode ?? ""}
              onChange={(e) => set("postalCode", e.target.value)}
              disabled={disabled}
              maxLength={20}
              inputMode="text"
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-phone">Teléfono</Label>
            <Input
              id="patient-phone"
              type="tel"
              value={value.phone ?? ""}
              onChange={(e) => set("phone", e.target.value)}
              disabled={disabled}
              maxLength={50}
              autoComplete="off"
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="patient-email">Mail</Label>
            <Input
              id="patient-email"
              aria-invalid={emailInvalid}
              aria-describedby={emailInvalid ? "patient-email-error" : undefined}
              type="email"
              value={value.email ?? ""}
              onChange={(e) => set("email", e.target.value)}
              disabled={disabled}
              maxLength={200}
              autoComplete="off"
            />
            {emailInvalid && (
              <p id="patient-email-error" className="text-sm text-red-700">
                Ingresá un email válido o dejá el campo vacío.
              </p>
            )}
          </div>
        </div>
      </details>

      {/* ── Cobertura ────────────────────────────────────────────────── */}
      <details className="rounded-xl border bg-card">
        <summary className="min-h-12 p-4 font-medium">
          Cobertura médica <span className="font-normal text-muted-foreground">· opcional</span>
        </summary>
        <div className="p-4 pt-0 grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="patient-coverage-status">Situación de cobertura</Label>
            <Select
              value={coverageStatus}
              onValueChange={(v) =>
                onChange({
                  ...value,
                  coverageStatus: v as PatientCoverageStatus,
                  coverage: v === "without_coverage" ? undefined : value.coverage,
                })
              }
              disabled={disabled}
            >
              <SelectTrigger id="patient-coverage-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COVERAGE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-coverage">Obra social / prepaga (opcional)</Label>
            <Input
              id="patient-coverage"
              value={value.coverage ?? ""}
              onChange={(e) => set("coverage", e.target.value)}
              disabled={disabled || coverageStatus === "without_coverage"}
              maxLength={300}
              autoComplete="off"
              placeholder={coverageStatus === "without_coverage" ? "Sin cobertura" : undefined}
            />
          </div>
        </div>
      </details>

      {/* ── Información complementaria ────────────────────────────────── */}
      <details className="rounded-xl border bg-card">
        <summary className="min-h-12 p-4 font-medium">
          Información complementaria{" "}
          <span className="font-normal text-muted-foreground">· opcional</span>
        </summary>
        <div className="p-4 pt-0 ">
          <p className="mb-4 text-sm text-muted-foreground">
            Dato administrativo; no alimenta el análisis de IA.
          </p>

          <div className="space-y-2">
            <Label htmlFor="patient-complementary-studies">Estudios complementarios</Label>
            <Textarea
              id="patient-complementary-studies"
              value={value.complementaryStudies ?? ""}
              onChange={(e) => set("complementaryStudies", e.target.value)}
              disabled={disabled}
              maxLength={5000}
              rows={4}
            />
          </div>
        </div>
      </details>
    </div>
  )
}
