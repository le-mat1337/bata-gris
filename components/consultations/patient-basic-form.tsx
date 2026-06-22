"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { User } from "lucide-react"
import type { NewConsultationPatientInput, PatientGender } from "@/lib/consultations/types"

/**
 * Datos opcionales mínimos del paciente (Sesión 5). Deliberadamente NO pide
 * domicilio, teléfono, email, nacionalidad ni persona a cargo: esa PII no
 * está modelada en el MVP (docs/DATA_MODEL.md) y no se persiste.
 */

const GENDER_OPTIONS: Array<{ value: PatientGender; label: string }> = [
  { value: "unknown", label: "No informado" },
  { value: "female", label: "Femenino" },
  { value: "male", label: "Masculino" },
  { value: "non_binary", label: "No binario" },
  { value: "other", label: "Otro" },
]

interface PatientBasicFormProps {
  value: NewConsultationPatientInput
  onChange: (value: NewConsultationPatientInput) => void
  disabled?: boolean
}

export function PatientBasicForm({ value, onChange, disabled = false }: PatientBasicFormProps) {
  const set = (field: keyof NewConsultationPatientInput, fieldValue: string) => {
    if (field === "age") {
      const parsed = Number.parseInt(fieldValue, 10)
      onChange({ ...value, age: Number.isNaN(parsed) ? undefined : parsed })
    } else {
      onChange({ ...value, [field]: fieldValue || undefined })
    }
  }

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5 text-base">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-primary">
            <User className="h-4 w-4" />
          </span>
          Datos del paciente (opcionales)
        </CardTitle>
        <CardDescription>
          Opcionales: la consulta puede crearse con paciente anónimo. No se piden datos de contacto.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="patient-full-name">Nombre completo</Label>
          <Input
            id="patient-full-name"
            value={value.fullName ?? ""}
            onChange={(e) => set("fullName", e.target.value)}
            disabled={disabled}
            maxLength={300}
            autoComplete="off"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="patient-dni">DNI</Label>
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
          <Label htmlFor="patient-age">Edad</Label>
          <Input
            id="patient-age"
            type="number"
            min={0}
            max={130}
            value={value.age ?? ""}
            onChange={(e) => set("age", e.target.value)}
            disabled={disabled}
          />
        </div>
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
        <div className="space-y-2">
          <Label htmlFor="patient-coverage">Cobertura (obra social / prepaga)</Label>
          <Input
            id="patient-coverage"
            value={value.coverage ?? ""}
            onChange={(e) => set("coverage", e.target.value)}
            disabled={disabled}
            maxLength={300}
            autoComplete="off"
          />
        </div>
      </CardContent>
    </Card>
  )
}
