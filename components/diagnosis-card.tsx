"use client"

import { Button } from "@/components/ui/button"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Stethoscope, CheckCircle } from "lucide-react"
import { useState } from "react"

interface DiagnosisCardProps {
  diagnosticos: any[]
}

export function DiagnosisCard({ diagnosticos }: DiagnosisCardProps) {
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

  return (
    <Card className="h-full flex flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-green-700">
          <Stethoscope className="h-5 w-5" />
          Diagnóstico Presuntivo
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-grow space-y-4">
        {diagnosticos && diagnosticos.length > 0 ? (
          diagnosticos.map((diagnostico: any, index: number) => (
            <div key={index} className="border rounded-lg p-3 bg-green-50 border-green-200">
              <div className="flex items-center justify-between mb-1">
                <h4 className="font-semibold text-green-800">{diagnostico.nombre}</h4>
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
              <p className="text-xs text-green-700 mb-1">{diagnostico.descripcion}</p>
              <div className="text-xs text-green-600">
                <strong>CIE-10:</strong> {diagnostico.codigoCIE10}
              </div>
            </div>
          ))
        ) : (
          <p className="text-gray-500 text-sm italic">No hay diagnósticos sugeridos por IA.</p>
        )}
      </CardContent>
    </Card>
  )
}
