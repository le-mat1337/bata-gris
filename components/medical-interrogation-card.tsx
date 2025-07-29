"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { BookOpen, ArrowRight, ClipboardList } from 'lucide-react'
import type { StructuredTranscriptionData } from "@/lib/transcription"

interface MedicalInterrogationCardProps {
  patientData: any
  handleInputChange: (field: string, value: string | number) => void
  transcriptionData: {
    transcription: string
    structured: StructuredTranscriptionData
  } | null
}

export function MedicalInterrogationCard({
  patientData,
  handleInputChange,
  transcriptionData,
}: MedicalInterrogationCardProps) {
  return (
    <Card className="h-full flex flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-blue-900">
          <ClipboardList className="h-5 w-5" />
          Interrogatorio Médico
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-grow space-y-4">
        <div>
          <Label htmlFor="motivoConsulta">Motivo de Consulta</Label>
          <Textarea
            id="motivoConsulta"
            value={patientData.motivoConsulta}
            onChange={(e) => handleInputChange("motivoConsulta", e.target.value)}
            placeholder="Motivo principal de la consulta"
            className="min-h-[80px]"
          />
        </div>

        <div>
          <Label htmlFor="sintomas">Síntomas</Label>
          <Textarea
            id="sintomas"
            value={patientData.sintomas}
            onChange={(e) => handleInputChange("sintomas", e.target.value)}
            placeholder="Descripción de síntomas actuales"
            className="min-h-[80px]"
          />
        </div>

        {/* Mostrar conversiones de terminología si existen */}
        {transcriptionData?.structured?.conversionesTerminologia &&
          transcriptionData.structured.conversionesTerminologia.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <h4 className="font-semibold mb-2 text-blue-900 flex items-center gap-2">
                <BookOpen className="h-4 w-4" />
                Conversiones de Terminología
              </h4>
              <div className="space-y-2">
                {transcriptionData.structured.conversionesTerminologia.map((conversion: any, index: number) => (
                  <div key={index} className="flex items-center gap-2 text-sm">
                    <span className="bg-yellow-100 px-2 py-1 rounded text-yellow-800">"{conversion.original}"</span>
                    <ArrowRight className="h-3 w-3 text-blue-600" />
                    <span className="bg-green-100 px-2 py-1 rounded text-green-800">"{conversion.medical}"</span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-blue-600 mt-2">
                * Conversiones automáticas aplicadas para estandarizar terminología médica
              </p>
            </div>
          )}

        <div>
          <Label htmlFor="alergias">Alergias</Label>
          <Textarea
            id="alergias"
            value={patientData.alergias}
            onChange={(e) => handleInputChange("alergias", e.target.value)}
            placeholder="Alergias conocidas o 'no informa'"
            className="min-h-[80px]"
          />
          {patientData.alergias === "no informa" && (
            <p className="text-xs text-gray-500 mt-1">
              * Campo completado automáticamente - no se mencionaron alergias en el interrogatorio
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="medicamentosActuales">Medicamentos Actuales</Label>
          <Textarea
            id="medicamentosActuales"
            value={patientData.medicamentosActuales}
            onChange={(e) => handleInputChange("medicamentosActuales", e.target.value)}
            placeholder="Medicamentos que toma actualmente o 'no informa'"
            className="min-h-[80px]"
          />
          {patientData.medicamentosActuales === "no informa" && (
            <p className="text-xs text-gray-500 mt-1">
              * Campo completado automáticamente - no se mencionaron medicamentos actuales
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="enfermedadesPreexistentes">Enfermedades Preexistentes</Label>
          <Textarea
            id="enfermedadesPreexistentes"
            value={patientData.enfermedadesPreexistentes}
            onChange={(e) => handleInputChange("enfermedadesPreexistentes", e.target.value)}
            placeholder="Enfermedades crónicas o previas"
            className="min-h-[80px]"
          />
          {patientData.enfermedadesPreexistentes === "no informa" && (
            <p className="text-xs text-gray-500 mt-1">* Campo completado automáticamente</p>
          )}
        </div>

        <div>
          <Label htmlFor="habitosToxicos">Hábitos Tóxicos</Label>
          <Textarea
            id="habitosToxicos"
            value={patientData.habitosToxicos}
            onChange={(e) => handleInputChange("habitosToxicos", e.target.value)}
            placeholder="Tabaco, alcohol, drogas o 'no informa'"
            className="min-h-[80px]"
          />
          {patientData.habitosToxicos === "no informa" && (
            <p className="text-xs text-gray-500 mt-1">* Campo completado automáticamente</p>
          )}
        </div>
        <div>
          <Label htmlFor="antecedentesQuirurgicos">Antecedentes Quirúrgicos</Label>
          <Textarea
            id="antecedentesQuirurgicos"
            value={patientData.antecedentesQuirurgicos}
            onChange={(e) => handleInputChange("antecedentesQuirurgicos", e.target.value)}
            placeholder="Cirugías previas o 'no informa'"
            className="min-h-[80px]"
          />
          {patientData.antecedentesQuirurgicos === "no informa" && (
            <p className="text-xs text-gray-500 mt-1">* Campo completado automáticamente</p>
          )}
        </div>

        <div>
          <Label htmlFor="antecedentesFamiliares">Enfermedades Familiares</Label> {/* Corrected label */}
          <Textarea
            id="antecedentesFamiliares" // Corrected ID
            value={patientData.antecedentesFamiliares} // Corrected field name
            onChange={(e) => handleInputChange("antecedentesFamiliares", e.target.value)} // Corrected field name
            placeholder="Antecedentes familiares relevantes"
            className="min-h-[80px]"
          />
        </div>
      </CardContent>
    </Card>
  )
}
