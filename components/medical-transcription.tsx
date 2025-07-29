"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { Separator } from "@/components/ui/separator"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { FileText, Edit, Save, Brain, ArrowRight, BookOpen } from "lucide-react"
import type { StructuredTranscriptionData } from "@/lib/transcription"

interface MedicalTranscriptionProps {
  data: {
    transcription: string
    structured: StructuredTranscriptionData
  } | null
  onAnalysisRequest: (analysis: any) => void
}

export function MedicalTranscription({ data, onAnalysisRequest }: MedicalTranscriptionProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [editedTranscription, setEditedTranscription] = useState("")
  const [structuredData, setStructuredData] = useState<StructuredTranscriptionData | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [showOriginal, setShowOriginal] = useState(false)

  useEffect(() => {
    if (data) {
      setEditedTranscription(data.transcription || "")
      setStructuredData(data.structured || null)
    }
  }, [data])

  const handleSaveEdit = () => {
    setIsEditing(false)
    // Aquí podrías guardar los cambios
  }

  const handleRequestAnalysis = async () => {
    if (!structuredData) return

    setIsProcessing(true)
    try {
      const response = await fetch("/api/ai-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ structuredData }),
      })

      const analysis = await response.json()
      onAnalysisRequest(analysis)
    } catch (error) {
      console.error("Error requesting AI analysis:", error)
    } finally {
      setIsProcessing(false)
    }
  }

  if (!data) {
    return (
      <Card className="w-full max-w-4xl mx-auto">
        <CardContent className="text-center py-12">
          <FileText className="h-12 w-12 text-gray-400 mx-auto mb-4" />
          <p className="text-gray-500">No hay transcripción disponible. Inicie una grabación primero.</p>
        </CardContent>
      </Card>
    )
  }

  console.log('strucuted data medic. transicption', structuredData)

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Conversiones de terminología */}
      {structuredData?.conversionesTerminologia && structuredData.conversionesTerminologia.length > 0 && (
        <Alert className="border-green-200 bg-green-50">
          <BookOpen className="h-4 w-4 text-green-600" />
          <AlertDescription className="text-green-800">
            <strong>Conversiones automáticas a terminología médica:</strong>
            <div className="mt-2 space-y-1">
              {structuredData.conversionesTerminologia.map((conversion: any, index: number) => (
                <div key={index} className="flex items-center gap-2 text-sm">
                  <span className="bg-yellow-100 px-2 py-1 rounded text-yellow-800">"{conversion.original}"</span>
                  <ArrowRight className="h-3 w-3 text-green-600" />
                  <span className="bg-green-100 px-2 py-1 rounded text-green-800">"{conversion.medical}"</span>
                </div>
              ))}
            </div>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Transcripción de la Consulta
            </CardTitle>
            <div className="flex gap-2">
              {structuredData?.transcripcionOriginal && (
                <Button variant="outline" size="sm" onClick={() => setShowOriginal(!showOriginal)}>
                  {showOriginal ? "Ver Médica" : "Ver Original"}
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => setIsEditing(!isEditing)}>
                <Edit className="h-4 w-4 mr-2" />
                {isEditing ? "Cancelar" : "Editar"}
              </Button>
              {isEditing && (
                <Button size="sm" onClick={handleSaveEdit}>
                  <Save className="h-4 w-4 mr-2" />
                  Guardar
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isEditing ? (
            <Textarea
              value={editedTranscription}
              onChange={(e) => setEditedTranscription(e.target.value)}
              className="min-h-[200px]"
              placeholder="Edite la transcripción aquí..."
            />
          ) : (
            <div className="space-y-4">
              <div className="bg-gray-50 p-4 rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <Badge variant={showOriginal ? "secondary" : "default"}>
                    {showOriginal ? "Transcripción Original" : "Terminología Médica"}
                  </Badge>
                </div>
                <p className="whitespace-pre-wrap">
                  {showOriginal
                    ? structuredData?.transcripcionOriginal || editedTranscription
                    : structuredData?.transcripcionMedica || editedTranscription}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {structuredData && (
        <div className="grid md:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Motivo de Consulta</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm">{structuredData.motivoConsulta || "No especificado"}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Síntomas Identificados</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {structuredData.sintomas && structuredData.sintomas.length > 0 ? (
                structuredData.sintomas.map((sintoma: any, index: number) => (
                  <div key={index} className="border rounded-lg p-3">
                    <div className="flex items-center gap-2 mb-2">
                      <Badge variant="default">{sintoma.medicalTerm}</Badge>
                      {sintoma.duration && <Badge variant="outline">{sintoma.duration}</Badge>}
                    </div>
                    {sintoma.originalTerm && (
                      <div className="text-xs text-gray-600 flex items-center gap-1">
                        <span className="bg-yellow-100 px-1 rounded">"{sintoma.originalTerm}"</span>
                        <ArrowRight className="h-3 w-3" />
                        <span className="bg-green-100 px-1 rounded">"{sintoma.medicalTerm}"</span>
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-gray-500 text-sm">No se identificaron síntomas específicos</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Antecedentes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div>
                <Badge variant="outline" className="mb-2">
                  Personales
                </Badge>
                <p className="text-sm">{structuredData.antecedentesPersonales || "No informa"}</p>
              </div>
              <Separator />
              <div>
                <Badge variant="outline" className="mb-2">
                  Familiares
                </Badge>
                <p className="text-sm">{structuredData.antecedentesFamiliares || "No informa"}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Información Adicional</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <strong className="text-sm">Alergias:</strong>
                <p className={`text-sm ${structuredData.alergias === "no informa" ? "text-gray-500 italic" : ""}`}>
                  {structuredData.alergias}
                </p>
              </div>
              <div>
                <strong className="text-sm">Medicamentos Actuales:</strong>
                <p
                  className={`text-sm ${structuredData.medicamentosActuales === "no informa" ? "text-gray-500 italic" : ""
                    }`}
                >
                  {structuredData.medicamentosActuales}
                </p>
              </div>
              <div>
                <strong className="text-sm">Hábitos Tóxicos:</strong>
                <p
                  className={`text-sm ${structuredData.habitosToxicos === "no informa" ? "text-gray-500 italic" : ""}`}
                >
                  {structuredData.habitosToxicos}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {structuredData && (
        <div className="text-center">
          <Button
            onClick={handleRequestAnalysis}
            disabled={isProcessing}
            size="lg"
            className="bg-purple-600 hover:bg-purple-700"
          >
            <Brain className="h-5 w-5 mr-2" />
            {isProcessing ? "Analizando con IA..." : "Solicitar Análisis de IA"}
          </Button>
        </div>
      )}
    </div>
  )
}
