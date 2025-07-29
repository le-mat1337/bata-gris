"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Separator } from "@/components/ui/separator"
import { Brain, AlertTriangle, Pill, Stethoscope, CheckCircle } from "lucide-react"

interface AIAnalysisProps {
  transcriptionData: any
  analysis: any
}

export function AIAnalysis({ transcriptionData, analysis }: AIAnalysisProps) {
  const [validatedItems, setValidatedItems] = useState<Set<string>>(new Set())

  const handleValidateItem = (itemId: string) => {
    const newValidated = new Set(validatedItems)
    if (newValidated.has(itemId)) {
      newValidated.delete(itemId)
    } else {
      newValidated.add(itemId)
    }
    setValidatedItems(newValidated)
  }

  if (!analysis) {
    return (
      <Card className="w-full max-w-4xl mx-auto">
        <CardContent className="text-center py-12">
          <Brain className="h-12 w-12 text-gray-400 mx-auto mb-4" />
          <p className="text-gray-500">
            No hay análisis de IA disponible. Complete la transcripción y solicite el análisis.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <Alert className="border-amber-200 bg-amber-50">
        <AlertTriangle className="h-4 w-4 text-amber-600" />
        <AlertDescription className="text-amber-800">
          <strong>Importante:</strong> Este análisis es generado por IA y debe ser validado por un médico profesional.
          No sustituye el criterio médico profesional.
        </AlertDescription>
      </Alert>

      <div className="grid md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Stethoscope className="h-5 w-5 text-blue-600" />
              Diagnósticos Presuntivos
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {analysis.diagnosticos?.map((diagnostico: any, index: number) => (
              <div key={index} className="border rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-semibold">{diagnostico.nombre}</h4>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        diagnostico.probabilidad > 70
                          ? "destructive"
                          : diagnostico.probabilidad > 40
                            ? "default"
                            : "secondary"
                      }
                    >
                      {diagnostico.probabilidad}%
                    </Badge>
                    <Button
                      size="sm"
                      variant={validatedItems.has(`dx-${index}`) ? "default" : "outline"}
                      onClick={() => handleValidateItem(`dx-${index}`)}
                    >
                      <CheckCircle className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <p className="text-sm text-gray-600 mb-2">{diagnostico.descripcion}</p>
                <div className="text-xs">
                  <strong>CIE-10:</strong> {diagnostico.codigoCIE10}
                </div>
                <div className="text-xs mt-1">
                  <strong>Fundamento:</strong> {diagnostico.fundamento}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Pill className="h-5 w-5 text-green-600" />
              Tratamiento Sugerido
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {analysis.tratamiento?.medicamentos?.map((medicamento: any, index: number) => (
              <div key={index} className="border rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-semibold">{medicamento.nombre}</h4>
                  <Button
                    size="sm"
                    variant={validatedItems.has(`med-${index}`) ? "default" : "outline"}
                    onClick={() => handleValidateItem(`med-${index}`)}
                  >
                    <CheckCircle className="h-4 w-4" />
                  </Button>
                </div>
                <div className="space-y-1 text-sm">
                  <p>
                    <strong>Dosis:</strong> {medicamento.dosis}
                  </p>
                  <p>
                    <strong>Frecuencia:</strong> {medicamento.frecuencia}
                  </p>
                  <p>
                    <strong>Duración:</strong> {medicamento.duracion}
                  </p>
                  <p>
                    <strong>Vía:</strong> {medicamento.via}
                  </p>
                </div>
                <div className="text-xs text-gray-600 mt-2">
                  <strong>Indicación:</strong> {medicamento.indicacion}
                </div>
              </div>
            ))}

            <Separator />

            <div>
              <h4 className="font-semibold mb-2">Medidas No Farmacológicas</h4>
              <ul className="space-y-1 text-sm">
                {analysis.tratamiento?.medidas?.map((medida: string, index: number) => (
                  <li key={index} className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-blue-600 rounded-full" />
                    {medida}
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Estudios Complementarios</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {analysis.estudios?.map((estudio: any, index: number) => (
                <div key={index} className="flex items-center justify-between p-3 border rounded">
                  <div>
                    <p className="font-medium">{estudio.nombre}</p>
                    <p className="text-sm text-gray-600">{estudio.justificacion}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        estudio.urgencia === "alta"
                          ? "destructive"
                          : estudio.urgencia === "media"
                            ? "default"
                            : "secondary"
                      }
                    >
                      {estudio.urgencia}
                    </Badge>
                    <Button
                      size="sm"
                      variant={validatedItems.has(`est-${index}`) ? "default" : "outline"}
                      onClick={() => handleValidateItem(`est-${index}`)}
                    >
                      <CheckCircle className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Seguimiento</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div>
                <h4 className="font-semibold mb-2">Próxima Cita</h4>
                <p className="text-sm">{analysis.seguimiento?.proximaCita || "A definir según evolución"}</p>
              </div>
              <Separator />
              <div>
                <h4 className="font-semibold mb-2">Signos de Alarma</h4>
                <ul className="space-y-1 text-sm">
                  {analysis.seguimiento?.signosAlarma?.map((signo: string, index: number) => (
                    <li key={index} className="flex items-center gap-2 text-red-600">
                      <AlertTriangle className="h-3 w-3" />
                      {signo}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Resumen de Validación Médica</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            <div>
              <div className="text-2xl font-bold text-blue-600">{analysis.diagnosticos?.length || 0}</div>
              <div className="text-sm text-gray-600">Diagnósticos</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-green-600">{analysis.tratamiento?.medicamentos?.length || 0}</div>
              <div className="text-sm text-gray-600">Medicamentos</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-purple-600">{analysis.estudios?.length || 0}</div>
              <div className="text-sm text-gray-600">Estudios</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-orange-600">{validatedItems.size}</div>
              <div className="text-sm text-gray-600">Validados</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
