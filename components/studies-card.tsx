"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { CheckCircle, FlaskConical } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"

interface StudiesCardProps {
  estudios: any[]
}

export function StudiesCard({ estudios }: StudiesCardProps) {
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
        <CardTitle className="flex items-center gap-2 text-blue-700">
          <FlaskConical className="h-5 w-5" />
          Estudios Complementarios
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-grow space-y-3">
        {estudios && estudios.length > 0 ? (
          estudios.map((estudio: any, index: number) => (
            <div
              key={index}
              className="flex items-center justify-between p-3 border rounded bg-blue-50 border-blue-200"
            >
              <div>
                <p className="font-medium text-blue-800">{estudio.nombre}</p>
                <p className="text-xs text-blue-700">{estudio.justificacion}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant={
                    estudio.urgencia === "alta" ? "destructive" : estudio.urgencia === "media" ? "default" : "secondary"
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
          ))
        ) : (
          <p className="text-gray-500 text-sm italic">No hay estudios sugeridos por IA.</p>
        )}
      </CardContent>
    </Card>
  )
}
