"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Copy, ExternalLink, CheckCircle } from "lucide-react"

export function FirebaseConfigHelper() {
  const [copied, setCopied] = useState<string | null>(null)

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text)
    setCopied(label)
    setTimeout(() => setCopied(null), 2000)
  }

  const envTemplate = `# ========================================
# CONFIGURACIÓN DE FIREBASE - PROYECTO: inter
# ========================================
# Reemplaza estos valores con los de tu proyecto Firebase

# 1. Ve a: https://console.firebase.google.com/project/inter/settings/general
# 2. Busca la sección "Tus apps"
# 3. Si no tienes una app web, haz clic en "Agregar app" y selecciona Web
# 4. Copia los valores de la configuración

NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSy... # Tu API Key aquí
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=inter.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=inter
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=inter.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=123456789012 # Tu Sender ID
NEXT_PUBLIC_FIREBASE_APP_ID=1:123456789012:web:abc123 # Tu App ID

# ========================================
# CONFIGURACIÓN DE OPENAI
# ========================================
OPENAI_API_KEY=sk-... # Tu OpenAI API Key aquí`

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <Card className="border-green-200 bg-green-50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-green-800">
            <CheckCircle className="h-5 w-5" />✅ Firebase Detectado Correctamente
          </CardTitle>
        </CardHeader>
        <CardContent className="text-green-700">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <strong>Proyecto:</strong> inter
            </div>
            <div>
              <strong>Región:</strong> nam5
            </div>
            <div>
              <strong>Base de datos:</strong> Cloud Firestore
            </div>
            <div>
              <strong>Colecciones:</strong> todos (con datos)
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>🔧 Pasos para Configurar tu Aplicación</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert>
            <AlertDescription>
              <strong>Paso 1:</strong> Ve a la configuración de tu proyecto Firebase para obtener las credenciales.
            </AlertDescription>
          </Alert>

          <div className="flex gap-2">
            <Button
              onClick={() =>
                window.open("https://console.firebase.google.com/project/inter/settings/general", "_blank")
              }
              className="flex items-center gap-2"
            >
              <ExternalLink className="h-4 w-4" />
              Abrir Configuración Firebase
            </Button>
          </div>

          <div className="bg-gray-50 p-4 rounded-lg">
            <h4 className="font-semibold mb-2">En la consola de Firebase:</h4>
            <ol className="list-decimal list-inside space-y-1 text-sm">
              <li>Busca la sección "Tus apps" en la página de configuración</li>
              <li>Si no tienes una app web, haz clic en "Agregar app" → Web (icono {"</>"}) </li>
              <li>Dale un nombre como "InterOMed" y registra la app</li>
              <li>Copia la configuración que aparece (const firebaseConfig = ...)</li>
              <li>Usa esos valores en tu archivo .env.local</li>
            </ol>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>📄 Plantilla para tu archivo .env.local</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="relative">
            <pre className="bg-gray-900 text-green-400 p-4 rounded-lg text-sm overflow-x-auto">{envTemplate}</pre>
            <Button
              onClick={() => copyToClipboard(envTemplate, "template")}
              className="absolute top-2 right-2"
              size="sm"
              variant="outline"
            >
              {copied === "template" ? <CheckCircle className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied === "template" ? "Copiado" : "Copiar"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>🔍 Verificación de Datos Existentes</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-4">He detectado que ya tienes datos en tu Firebase:</p>
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <h4 className="font-semibold mb-2">Paciente de ejemplo encontrado:</h4>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <strong>Nombre:</strong> Luis Perez
              </div>
              <div>
                <strong>DNI:</strong> 11716427
              </div>
              <div>
                <strong>Edad:</strong> 68 años
              </div>
              <div>
                <strong>Motivo:</strong> vértigo
              </div>
              <div>
                <strong>Síntomas:</strong> dolor de cabeza y mareos
              </div>
              <div>
                <strong>Cobertura:</strong> OSDE
              </div>
            </div>
          </div>
          <Alert className="mt-4">
            <AlertDescription>
              ✅ Una vez configurado correctamente, podrás ver todos estos datos en la aplicación InterOMed.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>⚠️ Importante: Reglas de Firestore</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-4">
            Para que la aplicación funcione correctamente, necesitas configurar las reglas de Firestore:
          </p>
          <div className="flex gap-2 mb-4">
            <Button
              onClick={() => window.open("https://console.firebase.google.com/project/inter/firestore/rules", "_blank")}
              variant="outline"
              className="flex items-center gap-2"
            >
              <ExternalLink className="h-4 w-4" />
              Abrir Reglas de Firestore
            </Button>
          </div>

          <div className="bg-gray-50 p-4 rounded-lg">
            <h4 className="font-semibold mb-2">Reglas recomendadas (para desarrollo):</h4>
            <pre className="bg-gray-900 text-green-400 p-3 rounded text-sm overflow-x-auto">
              {`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Permitir lectura y escritura para desarrollo
    match /{document=**} {
      allow read, write: if true;
    }
  }
}`}
            </pre>
            <Button
              onClick={() =>
                copyToClipboard(
                  `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if true;
    }
  }
}`,
                  "rules",
                )
              }
              className="mt-2"
              size="sm"
              variant="outline"
            >
              {copied === "rules" ? <CheckCircle className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied === "rules" ? "Copiado" : "Copiar Reglas"}
            </Button>
          </div>

          <Alert className="mt-4 border-yellow-200 bg-yellow-50">
            <AlertDescription className="text-yellow-800">
              <strong>Nota:</strong> Estas reglas son para desarrollo. En producción, deberías implementar reglas de
              seguridad más estrictas.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    </div>
  )
}
