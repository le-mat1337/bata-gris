"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { User, Loader2, BookOpen, ArrowRight, Save } from "lucide-react" // Added ClipboardList
import { toast } from "@/hooks/use-toast"
import type { StructuredTranscriptionData } from "@/lib/transcription"

interface PatientFormProps {
  transcriptionData: {
    transcription: string
    structured: StructuredTranscriptionData
  } | null
  aiAnalysis: any
  patientData: any // Ahora patientData se pasa como prop
  handleInputChange: (field: string, value: string | number) => void // handleInputChange se pasa como prop
}

export function PatientForm({ transcriptionData, aiAnalysis, patientData, handleInputChange }: PatientFormProps) {
  const [isLoading, setIsLoading] = useState(false)

  // useEffect para actualizar patientData en el componente padre
  // Este componente ya no maneja su propio estado de patientData, solo lo recibe y lo usa para guardar.
  // La lógica de pre-llenado se manejará en el componente padre (app/page.tsx)

  const handleSave = async () => {
    setIsLoading(true)
    try {
      // El doctor sale de la sesión en el servidor; acá solo van datos del
      // formulario. El servidor descarta la PII no modelada (domicilio, etc.).
      const response = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...patientData,
          estudiosComplementarios: patientData["Estudios Complementarios"],
          transcripcion: transcriptionData?.transcription ?? "",
          analisisIA: aiAnalysis ?? null,
        }),
      })

      if (response.ok) {
        toast({
          title: "Consulta guardada",
          description: "La consulta se guardó exitosamente.",
        })
      } else {
        throw new Error("Error al guardar")
      }
    } catch {
      toast({
        title: "Error",
        description: "No se pudo guardar la consulta. Intente nuevamente.",
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="w-full max-w-6xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-blue-900">
          <User className="h-5 w-5" />
          Historia Clínica del Paciente
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-grow space-y-6">
        <div className="grid md:grid-cols-2 gap-6">
          {/* Columna de Datos Personales */}
          <div>
            <h3 className="text-lg font-semibold mb-4 text-blue-900">Datos del Paciente</h3>
            <div className="grid gap-4">
              <div>
                <Label htmlFor="nombreApellido">Nombre y Apellido</Label>
                <Input
                  id="nombreApellido"
                  value={patientData.nombreApellido}
                  onChange={(e) => handleInputChange("nombreApellido", e.target.value)}
                  placeholder="Nombre completo del paciente"
                />
              </div>
              <div>
                <Label htmlFor="pteid">DNI</Label>
                <Input
                  id="pteid"
                  value={patientData.pteid}
                  onChange={(e) => handleInputChange("pteid", e.target.value)}
                  placeholder="Número de documento"
                />
              </div>
              <div>
                <Label htmlFor="edad">Edad</Label>
                <Input
                  id="edad"
                  type="number"
                  value={patientData.edad}
                  onChange={(e) => handleInputChange("edad", Number.parseInt(e.target.value) || 0)}
                  placeholder="Edad"
                />
              </div>
              <div>
                <Label htmlFor="fechaNacimiento">Fecha de Nacimiento</Label>
                <Input
                  id="fechaNacimiento"
                  value={patientData.fechaNacimiento}
                  onChange={(e) => handleInputChange("fechaNacimiento", e.target.value)}
                  placeholder="DD-MM-AA"
                />
              </div>
              <div>
                <Label htmlFor="genero">Género</Label>
                <Select value={patientData.genero} onValueChange={(value) => handleInputChange("genero", value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar género" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="M">Masculino</SelectItem>
                    <SelectItem value="F">Femenino</SelectItem>
                    <SelectItem value="X">Otro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="nacionalidad">Nacionalidad</Label>
                <Input
                  id="nacionalidad"
                  value={patientData.nacionalidad}
                  onChange={(e) => handleInputChange("nacionalidad", e.target.value)}
                  placeholder="Nacionalidad"
                />
              </div>
              <div>
                <Label htmlFor="Domicilio">Domicilio</Label>
                <Input
                  id="Domicilio"
                  value={patientData.Domicilio}
                  onChange={(e) => handleInputChange("Domicilio", e.target.value)}
                  placeholder="Dirección completa"
                />
              </div>
              <div>
                <Label htmlFor="Telefono">Teléfono</Label>
                <Input
                  id="Telefono"
                  value={patientData.Telefono}
                  onChange={(e) => handleInputChange("Telefono", e.target.value)}
                  placeholder="Número de teléfono"
                />
              </div>
              <div>
                <Label htmlFor="Email">Email</Label>
                <Input
                  id="Email"
                  type="email"
                  value={patientData.Email}
                  onChange={(e) => handleInputChange("Email", e.target.value)}
                  placeholder="Correo electrónico"
                />
              </div>
              <div>
                <Label htmlFor="cobertura">Cobertura Médica</Label>
                <Input
                  id="cobertura"
                  value={patientData.cobertura}
                  onChange={(e) => handleInputChange("cobertura", e.target.value)}
                  placeholder="Obra social o prepaga"
                />
              </div>
              <Separator className="col-span-full my-2" />
              <div>
                <h4 className="font-semibold mb-2 text-blue-800">Persona a Cargo</h4>
                <Label htmlFor="personaCargo">Nombre</Label>
                <Input
                  id="personaCargo"
                  value={patientData["Persona a cargo"]}
                  onChange={(e) => handleInputChange("Persona a cargo", e.target.value)}
                  placeholder="Nombre de la persona responsable"
                />
              </div>
              <div>
                <Label htmlFor="telefonoPersonaCargo">Teléfono</Label>
                <Input
                  id="telefonoPersonaCargo"
                  value={patientData["Telefono de Persona a cargo"]}
                  onChange={(e) => handleInputChange("Telefono de Persona a cargo", e.target.value)}
                  placeholder="Teléfono de contacto"
                />
              </div>
            </div>
          </div>

          {/* Columna de Interrogatorio Médico */}
          <div>
            <h3 className="text-lg font-semibold mb-4 text-blue-900">Interrogatorio Médico</h3>
            <div className="space-y-4">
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
                          <span className="bg-yellow-100 px-2 py-1 rounded text-yellow-800">
                            "{conversion.original}"
                          </span>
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
                <Label htmlFor="antecedentesFamiliares">Antecedentes Familiares</Label>
                <Textarea
                  id="antecedentesFamiliares"
                  value={patientData.antecedentesFamiliares}
                  onChange={(e) => handleInputChange("antecedentesFamiliares", e.target.value)}
                  placeholder="Antecedentes familiares relevantes"
                  className="min-h-[80px]"
                />
              </div>

              <div>
                <Label htmlFor="diagnosticoPresuntivo">Diagnóstico Presuntivo</Label>
                <Input
                  id="diagnosticoPresuntivo"
                  value={patientData.diagnosticoPresuntivo}
                  onChange={(e) => handleInputChange("diagnosticoPresuntivo", e.target.value)}
                  placeholder="Diagnóstico preliminar"
                />
              </div>

              <div>
                <Label htmlFor="planTerapeutico">Plan Terapéutico</Label>
                <Textarea
                  id="planTerapeutico"
                  value={patientData.planTerapeutico}
                  onChange={(e) => handleInputChange("planTerapeutico", e.target.value)}
                  placeholder="Plan de tratamiento detallado"
                  className="min-h-[120px]"
                />
              </div>

              <div>
                <Label htmlFor="estudiosComplementarios">Estudios Complementarios</Label>
                <Textarea
                  id="estudiosComplementarios"
                  value={patientData["Estudios Complementarios"]}
                  onChange={(e) => handleInputChange("Estudios Complementarios", e.target.value)}
                  placeholder="Estudios y análisis solicitados"
                  className="min-h-[80px]"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-center pt-6">
          <Button onClick={handleSave} size="lg" className="bg-green-600 hover:bg-green-700" disabled={isLoading}>
            {isLoading ? (
              <>
                <Loader2 className="h-5 w-5 mr-2 animate-spin" />
                Guardando consulta...
              </>
            ) : (
              <>
                <Save className="h-5 w-5 mr-2" />
                Guardar consulta
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
