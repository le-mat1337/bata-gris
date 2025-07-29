"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { CheckCircle, XCircle, AlertTriangle, RefreshCw } from "lucide-react"

export function FirebaseStatus() {
  const [status, setStatus] = useState<{
    isConfigured: boolean
    errors: string[]
    warnings: string[]
    projectId?: string
  }>({
    isConfigured: false,
    errors: [],
    warnings: [],
  })

  const checkFirebaseConfig = () => {
    const errors: string[] = []
    const warnings: string[] = []

    // Verificar variables de entorno
    const requiredVars = [
      "NEXT_PUBLIC_FIREBASE_API_KEY",
      "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
      "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
      "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
      "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
      "NEXT_PUBLIC_FIREBASE_APP_ID",
    ]

    const envVars: Record<string, string> = {}

    requiredVars.forEach((varName) => {
      const value = process.env[varName]
      envVars[varName] = value || ""

      if (!value) {
        errors.push(`❌ Falta la variable: ${varName}`)
      } else if (value === "undefined" || value === "null" || value === "your_api_key_here") {
        errors.push(`❌ Variable inválida: ${varName} = "${value}"`)
      } else if (value.length < 10) {
        warnings.push(`⚠️ Variable sospechosa: ${varName} parece muy corta`)
      }
    })

    // Verificar formato de API Key
    const apiKey = envVars.NEXT_PUBLIC_FIREBASE_API_KEY
    if (apiKey && !apiKey.startsWith("AIza")) {
      errors.push('❌ La API Key de Firebase debe comenzar con "AIza"')
    }

    // Verificar formato de Project ID
    const projectId = envVars.NEXT_PUBLIC_FIREBASE_PROJECT_ID
    if (projectId && projectId.includes("your_project")) {
      errors.push('❌ Debes reemplazar "your_project_id" con tu ID real de proyecto')
    }

    setStatus({
      isConfigured: errors.length === 0,
      errors,
      warnings,
      projectId,
    })
  }

  useEffect(() => {
    checkFirebaseConfig()
  }, [])

  return (
    <Card className="w-full max-w-4xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {status.isConfigured ? (
            <CheckCircle className="h-5 w-5 text-green-600" />
          ) : (
            <XCircle className="h-5 w-5 text-red-600" />
          )}
          Estado de Configuración Firebase
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2">
          <Badge variant={status.isConfigured ? "default" : "destructive"}>
            {status.isConfigured ? "✅ Configurado" : "❌ Error de Configuración"}
          </Badge>
          {status.projectId && <Badge variant="outline">Proyecto: {status.projectId}</Badge>}
          <Button variant="outline" size="sm" onClick={checkFirebaseConfig}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Verificar
          </Button>
        </div>

        {status.errors.length > 0 && (
          <Alert className="border-red-200 bg-red-50">
            <XCircle className="h-4 w-4 text-red-600" />
            <AlertDescription className="text-red-800">
              <strong>Errores de configuración:</strong>
              <ul className="mt-2 space-y-1">
                {status.errors.map((error, index) => (
                  <li key={index} className="text-sm">
                    {error}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {status.warnings.length > 0 && (
          <Alert className="border-yellow-200 bg-yellow-50">
            <AlertTriangle className="h-4 w-4 text-yellow-600" />
            <AlertDescription className="text-yellow-800">
              <strong>Advertencias:</strong>
              <ul className="mt-2 space-y-1">
                {status.warnings.map((warning, index) => (
                  <li key={index} className="text-sm">
                    {warning}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        <div className="bg-gray-50 p-4 rounded-lg">
          <h4 className="font-semibold mb-2">Variables de Entorno Requeridas:</h4>
          <div className="grid grid-cols-1 gap-2 text-sm font-mono">
            {[
              "NEXT_PUBLIC_FIREBASE_API_KEY",
              "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
              "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
              "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
              "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
              "NEXT_PUBLIC_FIREBASE_APP_ID",
            ].map((varName) => {
              const value = process.env[varName]
              const isValid = value && value !== "undefined" && value !== "null" && !value.includes("your_")

              return (
                <div key={varName} className="flex items-center gap-2">
                  {isValid ? (
                    <CheckCircle className="h-3 w-3 text-green-600" />
                  ) : (
                    <XCircle className="h-3 w-3 text-red-600" />
                  )}
                  <span className={isValid ? "text-green-700" : "text-red-700"}>{varName}</span>
                  {value && <span className="text-gray-500">= {value.substring(0, 20)}...</span>}
                </div>
              )
            })}
          </div>
        </div>

        {!status.isConfigured && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <h4 className="font-semibold mb-2 text-blue-900">🔧 Cómo solucionar:</h4>
            <ol className="list-decimal list-inside space-y-2 text-sm text-blue-800">
              <li>
                Ve a la{" "}
                <a
                  href="https://console.firebase.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  Consola de Firebase
                </a>
              </li>
              <li>Selecciona tu proyecto o crea uno nuevo</li>
              <li>Ve a "Configuración del proyecto" (ícono de engranaje)</li>
              <li>En la sección "Tus apps", busca la configuración web</li>
              <li>
                Copia los valores y agrégalos a tu archivo <code>.env.local</code>
              </li>
              <li>Reinicia el servidor de desarrollo</li>
            </ol>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
