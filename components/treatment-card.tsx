"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CheckCircle, Pill } from "lucide-react"
import { useState } from "react"
import { Separator } from "@/components/ui/separator"

interface TreatmentCardProps {
  tratamiento: any
}

export function TreatmentCard({ tratamiento }: TreatmentCardProps) {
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
        <CardTitle className="flex items-center gap-2 text-purple-700">
          <Pill className="h-5 w-5" />
          Tratamiento Sugerido
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-grow space-y-4">
        {tratamiento?.medicamentos && tratamiento.medicamentos.length > 0 ? (
          tratamiento.medicamentos.map((medicamento: any, index: number) => (
            <div key={index} className="border rounded-lg p-3 bg-purple-50 border-purple-200">
              <div className="flex items-center justify-between mb-1">
                <h4 className="font-semibold text-purple-800">{medicamento.nombre}</h4>
                <Button
                  size="sm"
                  variant={validatedItems.has(`med-${index}`) ? "default" : "outline"}
                  onClick={() => handleValidateItem(`med-${index}`)}
                >
                  <CheckCircle className="h-4 w-4" />
                </Button>
              </div>
              <div className="space-y-1 text-xs text-purple-700">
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
              <div className="text-xs text-purple-600 mt-2">
                <strong>Indicación:</strong> {medicamento.indicacion}
              </div>
            </div>
          ))
        ) : (
          <p className="text-gray-500 text-sm italic">No hay medicamentos sugeridos por IA.</p>
        )}

        {tratamiento?.medidas && tratamiento.medidas.length > 0 && (
          <>
            <Separator className="my-3 bg-purple-200" />
            <div>
              <h4 className="font-semibold mb-2 text-purple-900">Medidas No Farmacológicas</h4>
              <ul className="space-y-1 text-sm text-purple-700">
                {tratamiento.medidas.map((medida: string, index: number) => (
                  <li key={index} className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-purple-600 rounded-full" />
                    {medida}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
