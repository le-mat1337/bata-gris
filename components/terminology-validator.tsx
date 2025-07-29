"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { validateMedicalTerminology, convertToMedicalTerminology } from "@/lib/medical-terminology"
import { CheckCircle, AlertTriangle, ArrowRight, BookOpen, ChevronDown, ChevronUp } from "lucide-react" // Added Chevron icons

interface TerminologyValidatorProps {
  initialText?: string
  onValidatedText?: (text: string) => void
}

export function TerminologyValidator({ initialText = "", onValidatedText }: TerminologyValidatorProps) {
  const [inputText, setInputText] = useState(initialText)
  const [validation, setValidation] = useState<any>(null)
  const [conversion, setConversion] = useState<any>(null)
  const [showDetails, setShowDetails] = useState(false)

  useEffect(() => {
    if (inputText.trim()) {
      const validationResult = validateMedicalTerminology(inputText)
      const conversionResult = convertToMedicalTerminology(inputText)

      setValidation(validationResult)
      setConversion(conversionResult)
    } else {
      setValidation(null)
      setConversion(null)
    }
  }, [inputText])

  const handleApplyConversions = () => {
    if (conversion?.convertedText) {
      setInputText(conversion.convertedText)
      onValidatedText?.(conversion.convertedText)
    }
  }

  return (
    <Card className="w-full max-w-4xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="h-5 w-5" />
          Validador de Terminología Médica
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-2">Texto a validar:</label>
          <Textarea
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Escriba el texto médico aquí... (ej: 'El paciente tiene dolor de panza y mareos')"
            className="min-h-[120px]"
          />
        </div>

        {validation && (
          <Alert className={validation.isValid ? "border-green-200 bg-green-50" : "border-yellow-200 bg-yellow-50"}>
            {validation.isValid ? (
              <CheckCircle className="h-4 w-4 text-green-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-yellow-600" />
            )}
            <AlertDescription className={validation.isValid ? "text-green-800" : "text-yellow-800"}>
              {validation.isValid ? (
                <strong>✓ Terminología médica correcta</strong>
              ) : (
                <div>
                  <strong>Términos coloquiales detectados.</strong>
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => setShowDetails(!showDetails)}
                    className="p-0 h-auto ml-2 text-yellow-800"
                  >
                    {showDetails ? (
                      <>
                        Ocultar detalles <ChevronUp className="h-3 w-3 ml-1" />
                      </>
                    ) : (
                      <>
                        Ver detalles <ChevronDown className="h-3 w-3 ml-1" />
                      </>
                    )}
                  </Button>
                  {showDetails && (
                    <div className="mt-2 space-y-1">
                      {validation.suggestions.map((suggestion: string, index: number) => (
                        <div key={index} className="text-sm">
                          {suggestion}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </AlertDescription>
          </Alert>
        )}

        {conversion && conversion.conversions.length > 0 && (
          <div className="space-y-4">
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <h4 className="font-semibold mb-3 text-blue-900">Conversiones Sugeridas:</h4>
              <div className="space-y-2">
                {conversion.conversions.map((conv: any, index: number) => (
                  <div key={index} className="flex items-center gap-2">
                    <Badge variant="secondary">"{conv.original}"</Badge>
                    <ArrowRight className="h-3 w-3 text-blue-600" />
                    <Badge variant="default">"{conv.medical}"</Badge>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <h4 className="font-semibold mb-2 text-green-900">Texto con Terminología Médica:</h4>
              <p className="text-sm bg-white p-3 rounded border">{conversion.convertedText}</p>
            </div>

            <div className="flex justify-center">
              <Button onClick={handleApplyConversions} className="bg-green-600 hover:bg-green-700">
                Aplicar Conversiones
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
