"use client"

import { useState, useEffect, useCallback } from "react"
import { VoiceRecorder } from "@/components/voice-recorder"
import { MedicalTranscription } from "@/components/medical-transcription"
import { PatientForm } from "@/components/patient-form"
import { PatientList } from "@/components/patient-list"
import { FirebaseConfigHelper } from "@/components/firebase-config-helper"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Mic, AlertTriangle, PlusCircle } from "lucide-react"
import type { StructuredTranscriptionData } from "@/lib/transcription"
import type { PatientData } from "@/lib/firebase-operations"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

export default function InterOMedPage() {
  const [currentSession, setCurrentSession] = useState<string | null>(null)
  const [transcriptionData, setTranscriptionData] = useState<any>(null)
  const [aiAnalysis, setAiAnalysis] = useState<any>(null)
  const [selectedPatient, setSelectedPatient] = useState<PatientData | null>(null) // Estado para el paciente seleccionado

  // TODO(seguridad/datos): médico y paciente hardcodeados con PII ficticia.
  // El médico debe salir de la sesión (Supabase Auth) y el paciente de fixtures
  // demo o selección real. Ver docs/CURRENT_REPO_AUDIT.md (hallazgo #5) y
  // docs/NEXT_SESSIONS_PLAN.md (Sesión 5).
  const [patientFormData, setPatientFormData] = useState<Omit<PatientData, "fechaConsulta" | "id" | "source">>({
    doctorNombre: "Dr. Leandro Balboni",
    doctorMatricula: "680108",
    nombreApellido: "Cristina Perez", // Nombre por defecto
    pteid: "27890123", // DNI de ejemplo para Cristina Perez
    edad: 45,
    fechaNacimiento: "05-03-79",
    genero: "F",
    nacionalidad: "argentina",
    Domicilio: "Av. Libertador 1234, CABA",
    Telefono: "1155551234",
    Email: "cristina.perez@example.com",
    cobertura: "Swiss Medical",
    "Persona a cargo": "Juan Perez (Esposo)",
    "Telefono de Persona a cargo": "1155555678",
    motivoConsulta: "", // Vacío para nueva consulta
    sintomas: "", // Vacío para nueva consulta
    alergias: "no informa", // Default para nueva consulta
    enfermedadesPreexistentes: "no informa", // Default para nueva consulta
    antecedentesFamiliares: "no informa", // Default para nueva consulta
    diagnosticoPresuntivo: "", // Vacío para nueva consulta
    planTerapeutico: "", // Vacío para nueva consulta
    "Estudios Complementarios": "", // Vacío para nueva consulta
    medicamentosActuales: "no informa", // Default para nueva consulta
    habitosToxicos: "no informa", // Default para nueva consulta
    antecedentesQuirurgicos: "no informa", // Default para nueva consulta
  })

  const hideFirebaseConfig = process.env.NEXT_PUBLIC_HIDE_FIREBASE_CONFIG === "true"

  // Función para resetear el formulario a una nueva consulta (todos los campos en blanco, excepto el nombre por defecto)
  const startNewConsultation = useCallback(() => {
    setSelectedPatient(null) // Deseleccionar cualquier paciente
    setTranscriptionData(null)
    setAiAnalysis(null)
    setPatientFormData({
      doctorNombre: "Dr. Leandro Balboni",
      doctorMatricula: "680108",
      nombreApellido: "Cristina Perez", // Mantener nombre por defecto
      pteid: "27890123", // Mantener DNI por defecto
      edad: 45,
      fechaNacimiento: "05-03-79",
      genero: "F",
      nacionalidad: "argentina",
      Domicilio: "Av. Libertador 1234, CABA",
      Telefono: "1155551234",
      Email: "cristina.perez@example.com",
      cobertura: "Swiss Medical",
      "Persona a cargo": "Juan Perez (Esposo)",
      "Telefono de Persona a cargo": "1155555678",
      motivoConsulta: "",
      sintomas: "",
      alergias: "no informa",
      enfermedadesPreexistentes: "no informa",
      antecedentesFamiliares: "no informa",
      diagnosticoPresuntivo: "",
      planTerapeutico: "",
      "Estudios Complementarios": "",
      medicamentosActuales: "no informa",
      habitosToxicos: "no informa",
      antecedentesQuirurgicos: "no informa",
    })
  }, [])

  // Efecto para cargar los datos del paciente seleccionado en el formulario
  useEffect(() => {
    if (selectedPatient) {
      setPatientFormData((prev) => ({
        ...prev,
        // Cargar SOLO los datos demográficos del paciente seleccionado
        nombreApellido: selectedPatient.nombreApellido || "",
        pteid: selectedPatient.pteid || "",
        edad: selectedPatient.edad || 0,
        fechaNacimiento: selectedPatient.fechaNacimiento || "",
        genero: selectedPatient.genero || "",
        nacionalidad: selectedPatient.nacionalidad || "",
        Domicilio: selectedPatient.Domicilio || "",
        Telefono: selectedPatient.Telefono || "",
        Email: selectedPatient.Email || "",
        cobertura: selectedPatient.cobertura || "",
        "Persona a cargo": selectedPatient["Persona a cargo"] || "",
        "Telefono de Persona a cargo": selectedPatient["Telefono de Persona a cargo"] || "",
        // Asegurar que los campos del interrogatorio estén en blanco para la nueva consulta
        motivoConsulta: "",
        sintomas: "",
        alergias: "no informa",
        enfermedadesPreexistentes: "no informa",
        antecedentesFamiliares: "no informa",
        diagnosticoPresuntivo: "",
        planTerapeutico: "",
        "Estudios Complementarios": "",
        medicamentosActuales: "no informa",
        habitosToxicos: "no informa",
        antecedentesQuirurgicos: "no informa",
      }))
      // Al cargar un paciente, resetear la transcripción y el análisis de IA para la nueva sesión
      setTranscriptionData(null)
      setAiAnalysis(null)
    } else {
      // Si no hay paciente seleccionado, asegurar que los datos demográficos también estén vacíos
      // Excepto el nombre y DNI de Cristina Perez que son el default
      setPatientFormData((prev) => ({
        ...prev,
        nombreApellido: "Cristina Perez",
        pteid: "27890123",
        edad: 45,
        fechaNacimiento: "05-03-79",
        genero: "F",
        nacionalidad: "argentina",
        Domicilio: "Av. Libertador 1234, CABA",
        Telefono: "1155551234",
        Email: "cristina.perez@example.com",
        cobertura: "Swiss Medical",
        "Persona a cargo": "Juan Perez (Esposo)",
        "Telefono de Persona a cargo": "1155555678",
      }))
    }
  }, [selectedPatient])

  // Efecto para pre-llenar campos del interrogatorio con transcripción estructurada
  // TODO(seguridad-clinica): el análisis IA se dispara automáticamente sin revisión
  // médica previa y autocompleta diagnóstico/plan. Debe gatearse por confirmación
  // explícita del médico. Ver docs/CURRENT_REPO_AUDIT.md (hallazgos #2 y #4).
  useEffect(() => {
    if (transcriptionData?.structured) {
      const structured: StructuredTranscriptionData = transcriptionData.structured
      setPatientFormData((prev) => ({
        ...prev,
        motivoConsulta: structured.motivoConsulta || prev.motivoConsulta,
        sintomas:
          structured.sintomas && Array.isArray(structured.sintomas)
            ? structured.sintomas.map((s: any) => s.medicalTerm || s.symptom).join(", ")
            : "no informa",
        alergias: structured.alergias || "no informa",
        medicamentosActuales: structured.medicamentosActuales || "no informa",
        habitosToxicos: structured.habitosToxicos || "no informa",
        antecedentesQuirurgicos: structured.antecedentesQuirurgicos || "no informa",
        enfermedadesPreexistentes: structured.enfermedadesPreexistentes || "no informa",
        antecedentesFamiliares: structured.antecedentesFamiliares || prev.antecedentesFamiliares,
      }))

      // Trigger AI analysis immediately after structured transcription is available
      const requestAIAnalysis = async () => {
        try {
          const response = await fetch("/api/ai-analysis", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ structuredData: structured }),
          })
          const analysis = await response.json()
          setAiAnalysis(analysis) // Set the AI analysis result
        } catch (error) {
          console.error("Error requesting AI analysis:", error)
          setAiAnalysis(null) // Clear analysis on error
        }
      }
      requestAIAnalysis()
    }
  }, [transcriptionData])

  // Efecto para pre-llenar campos del interrogatorio con análisis de IA
  useEffect(() => {
    if (aiAnalysis) {
      setPatientFormData((prev) => ({
        ...prev,
        diagnosticoPresuntivo: aiAnalysis.diagnosticos?.[0]?.nombre || "", // Take first diagnosis
        planTerapeutico:
          aiAnalysis.tratamiento?.medicamentos
            ?.map((med: any) => `${med.nombre} - ${med.dosis} - ${med.frecuencia}`)
            .join("; ") ||
          (aiAnalysis.tratamiento?.medidas?.length > 0
            ? `Medidas no farmacológicas: ${aiAnalysis.tratamiento.medidas.join("; ")}`
            : ""),
        "Estudios Complementarios": aiAnalysis.estudios?.map((est: any) => est.nombre).join(", ") || "",
      }))
    }
  }, [aiAnalysis])

  const handleInputChange = (field: string, value: string | number) => {
    setPatientFormData((prev) => ({ ...prev, [field]: value }))
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-white p-4">
      <div className="max-w-7xl mx-auto space-y-6">
        <header className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-4">
            <h1 className="text-4xl font-bold text-gray-900">InterOMed</h1>
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
            <h2 className="text-xl font-semibold text-blue-900">Dr. Leandro Balboni</h2>
            <p className="text-blue-700">Matrícula: 680108</p>
            <p className="text-sm text-blue-600">Proyecto Firebase: inter (nam5)</p>
          </div>
          <p className="text-lg text-gray-600">Sistema Inteligente de Interrogatorio Médico por Voz</p>
        </header>

        {/* Main Grid Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Recording Control (now spans 3 columns for better visibility) */}
          <Card className="lg:col-span-3 bg-blue-600 text-white">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-xl">
                <Mic className="h-5 w-5" />
                Control de Grabación
              </CardTitle>
            </CardHeader>
            <CardContent>
              <VoiceRecorder onSessionStart={setCurrentSession} onTranscriptionComplete={setTranscriptionData} />
            </CardContent>
          </Card>

          {/* Transcripción de la Consulta */}
          <section id="transcripcion" className="lg:col-span-3 space-y-6">
            <h2 className="text-2xl font-bold text-gray-800 text-center">Transcripción de la Consulta</h2>
            <MedicalTranscription data={transcriptionData}
              onAnalysisRequest={function (analysis: any): void {
                throw new Error("Function not implemented.")
              }} />
          </section>

          {/* Aviso de Validación Profesional */}
          <div className="lg:col-span-3">
            <Alert className="border-blue-200 bg-blue-50">
              <AlertTriangle className="h-4 w-4 text-blue-600" />
              <AlertDescription className="text-blue-800">
                <strong>Aviso de validación profesional:</strong> La información generada automáticamente por el sistema
                mediante inteligencia artificial debe ser revisada y validada por el médico tratante antes de su
                integración definitiva a la Historia Clínica Electrónica (HCE). Usted podrá aceptar los datos mediante
                la confirmación o agregar alguna observación si lo cree pertinente.
              </AlertDescription>
            </Alert>
          </div>

          {/* Patient Form (now includes both patient details and medical interrogation) */}
          <div className="lg:col-span-3">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-2xl font-bold text-gray-800">Historia Clínica del Paciente</h2>
              <Button
                onClick={startNewConsultation}
                variant="outline"
                className="flex items-center gap-2 bg-transparent"
              >
                <PlusCircle className="h-4 w-4" />
                Nueva Consulta
              </Button>
            </div>
            <PatientForm
              transcriptionData={transcriptionData}
              patientData={patientFormData} // Usar patientFormData
              handleInputChange={handleInputChange}
              aiAnalysis={undefined}
            //isNewConsultation={!selectedPatient} // Pasar si es nueva consulta
            />
          </div>

          <Separator className="my-8 lg:col-span-3" />

          <section id="pacientes" className="lg:col-span-3 space-y-6">
            <h2 className="text-2xl font-bold text-gray-800 text-center">Pacientes Registrados</h2>
            {/* <PatientList onSelectPatient={setSelectedPatient} /> Pasar la función para seleccionar paciente */}
          </section>

          <Separator className="my-8 lg:col-span-3" />

          {!hideFirebaseConfig && (
            <section id="configuracion-firebase" className="lg:col-span-3 space-y-6">
              <h2 className="text-2xl font-bold text-gray-800 text-center">Configuración de Firebase</h2>
              <FirebaseConfigHelper />
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
