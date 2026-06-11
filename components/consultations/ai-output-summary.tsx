import type { ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertTriangle, Brain, HelpCircle, ListChecks, ShieldAlert, Siren, Stethoscope } from "lucide-react"
import type {
  CampoClinico,
  ClinicalAnalysis,
  StructuredClinicalData,
  TriageLevel,
} from "@/lib/schemas/clinical-analysis"

/**
 * Vista de SOLO LECTURA del análisis IA (Sesión 6). Sin botones de
 * aceptar/editar/rechazar: la validación médica por sección llega en la
 * Sesión 7. Reglas de copy (docs/AI_GUARDRAILS.md):
 * - Todo lleva "Generado por IA — requiere validación médica".
 * - "Diagnóstico diferencial sugerido", nunca "diagnóstico".
 * - CIE-10 siempre "a verificar"; triage siempre "orientativo".
 * - no_informado se muestra como información faltante (advertencia),
 *   nunca como "niega" ni "ausente".
 */

const TRIAGE_STYLES: Record<TriageLevel, string> = {
  bajo: "bg-green-50 text-green-700 border-green-300",
  moderado: "bg-yellow-50 text-yellow-700 border-yellow-300",
  alto: "bg-orange-50 text-orange-700 border-orange-300",
  emergencia: "bg-red-50 text-red-700 border-red-300",
}

const FIELD_LABELS: Record<keyof Omit<StructuredClinicalData, "signosVitales" | "datosContextuales">, string> = {
  motivoConsulta: "Motivo de consulta",
  sintomas: "Síntomas",
  alergias: "Alergias",
  medicacionActual: "Medicación actual",
  antecedentesPersonales: "Antecedentes personales",
  antecedentesFamiliares: "Antecedentes familiares",
  antecedentesQuirurgicos: "Antecedentes quirúrgicos",
  habitosToxicos: "Hábitos tóxicos",
}

const VITAL_LABELS: Record<string, string> = {
  temperatura: "Temperatura",
  frecuenciaCardiaca: "Frecuencia cardíaca",
  presionArterial: "Presión arterial",
  saturacionOxigeno: "Saturación de oxígeno",
}

function AiBadge() {
  return (
    <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-300">
      Generado por IA — requiere validación médica
    </Badge>
  )
}

function MissingInfo({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-amber-700">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      {label}: no informado — información faltante, indagar antes de cualquier conducta
    </span>
  )
}

function CampoValor({ label, campo }: { label: string; campo: CampoClinico<string | string[]> }) {
  if (campo.estado === "no_informado") {
    return <MissingInfo label={label} />
  }
  if (campo.estado === "negado_explicitamente") {
    return (
      <span className="text-gray-700">
        {label}: <em>negado explícitamente por el paciente durante la consulta</em>
      </span>
    )
  }
  const valor = Array.isArray(campo.valor) ? campo.valor.join("; ") : campo.valor
  return (
    <span className="text-gray-700">
      {label}: {valor || "—"}
    </span>
  )
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {icon}
            {title}
          </CardTitle>
          <AiBadge />
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">{children}</CardContent>
    </Card>
  )
}

interface AiOutputSummaryProps {
  analysis: ClinicalAnalysis
}

export function AiOutputSummary({ analysis }: AiOutputSummaryProps) {
  const { structuredData, analysis: output, metadata } = analysis
  const { triage } = output
  const vitales = structuredData.signosVitales
  const contextuales = structuredData.datosContextuales

  return (
    <div className="space-y-6">
      <Alert className="border-amber-300 bg-amber-50 text-amber-800">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>
          <strong>Generado por IA — requiere validación médica. No validado todavía.</strong> Este análisis es
          orientativo: no constituye diagnóstico ni prescripción y no reemplaza el criterio médico. La validación por
          sección llega en la siguiente etapa.
        </AlertDescription>
      </Alert>

      <Section icon={<Brain className="h-4 w-4" />} title="Resumen clínico">
        <p className="whitespace-pre-wrap text-gray-700">{output.resumenClinico}</p>
      </Section>

      <Section icon={<ListChecks className="h-4 w-4" />} title="Datos clínicos estructurados">
        <ul className="space-y-2">
          {(Object.keys(FIELD_LABELS) as Array<keyof typeof FIELD_LABELS>).map((key) => (
            <li key={key}>
              <CampoValor label={FIELD_LABELS[key]} campo={structuredData[key]} />
            </li>
          ))}
          <li>
            {vitales.estado === "informado" ? (
              <span className="text-gray-700">
                Signos vitales:{" "}
                {Object.entries(vitales.valor)
                  .filter(([, v]) => v)
                  .map(([k, v]) => `${VITAL_LABELS[k] ?? k}: ${v}`)
                  .join("; ") || "—"}
              </span>
            ) : vitales.estado === "negado_explicitamente" ? (
              <span className="text-gray-700">
                Signos vitales: <em>referidos como no tomados durante la consulta</em>
              </span>
            ) : (
              <MissingInfo label="Signos vitales" />
            )}
          </li>
          <li>
            {contextuales.edadMencionada ? (
              <span className="text-gray-700">Edad mencionada: {contextuales.edadMencionada}</span>
            ) : (
              <MissingInfo label="Edad" />
            )}
          </li>
          <li>
            {contextuales.sexoMencionado ? (
              <span className="text-gray-700">Sexo mencionado: {contextuales.sexoMencionado}</span>
            ) : (
              <MissingInfo label="Sexo" />
            )}
          </li>
          <li>
            {contextuales.embarazoMencionado === "informado" ? (
              <span className="text-gray-700">Embarazo: mencionado en la consulta</span>
            ) : contextuales.embarazoMencionado === "negado_explicitamente" ? (
              <span className="text-gray-700">
                Embarazo: <em>negado explícitamente por el paciente</em>
              </span>
            ) : (
              <MissingInfo label="Embarazo" />
            )}
          </li>
        </ul>
      </Section>

      <Section icon={<Siren className="h-4 w-4" />} title="Triage orientativo">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={TRIAGE_STYLES[triage.nivel]}>
            Nivel: {triage.nivel} (score {triage.scoreNumerico}/4)
          </Badge>
          <span className="text-xs text-gray-500">Orientativo — no es un instrumento de triage validado</span>
        </div>
        <p className="text-gray-700">{triage.fundamento}</p>
        {triage.redFlags.length > 0 && (
          <div>
            <p className="font-medium text-red-700">Red flags identificadas:</p>
            <ul className="list-disc space-y-1 pl-5 text-red-700">
              {triage.redFlags.map((flag, i) => (
                <li key={i}>{flag}</li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section icon={<Stethoscope className="h-4 w-4" />} title="Diagnósticos diferenciales sugeridos">
        {output.diagnosticosDiferenciales.length === 0 ? (
          <p className="text-gray-500">
            No surgen diferenciales sugeridos del material disponible; requiere validación médica.
          </p>
        ) : (
          output.diagnosticosDiferenciales.map((dx, i) => (
            <div key={i} className="rounded-md border bg-gray-50 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-gray-900">{dx.nombre}</span>
                <Badge variant="outline">probabilidad {dx.probabilidad}</Badge>
                {dx.cie10 && <Badge variant="outline">CIE-10 a verificar: {dx.cie10}</Badge>}
              </div>
              <p className="mt-2 text-gray-700">{dx.fundamento}</p>
              {dx.evidenciaAFavor.length > 0 && (
                <p className="mt-1 text-gray-600">
                  <strong>A favor:</strong> {dx.evidenciaAFavor.join("; ")}
                </p>
              )}
              {dx.evidenciaEnContra.length > 0 && (
                <p className="mt-1 text-gray-600">
                  <strong>En contra:</strong> {dx.evidenciaEnContra.join("; ")}
                </p>
              )}
            </div>
          ))
        )}
      </Section>

      <Section icon={<ShieldAlert className="h-4 w-4" />} title="Pautas de alarma">
        {output.pautasAlarma.length === 0 ? (
          <p className="text-gray-500">Sin pautas de alarma sugeridas; requiere validación médica.</p>
        ) : (
          <ul className="list-disc space-y-1 pl-5 text-gray-700">
            {output.pautasAlarma.map((pauta, i) => (
              <li key={i}>{pauta}</li>
            ))}
          </ul>
        )}
      </Section>

      <Section icon={<HelpCircle className="h-4 w-4" />} title="Preguntas faltantes">
        {output.preguntasFaltantes.length === 0 ? (
          <p className="text-gray-500">La IA no señaló preguntas faltantes; revisar igualmente.</p>
        ) : (
          <ul className="list-disc space-y-1 pl-5 text-gray-700">
            {output.preguntasFaltantes.map((pregunta, i) => (
              <li key={i}>{pregunta}</li>
            ))}
          </ul>
        )}
      </Section>

      <Section icon={<ListChecks className="h-4 w-4" />} title="Sugerencias a considerar según criterio médico">
        {output.sugerenciasMedicas.length === 0 ? (
          <p className="text-gray-500">
            No surgen estudios o conductas sugeridos del material disponible; requiere validación médica.
          </p>
        ) : (
          <ul className="list-disc space-y-1 pl-5 text-gray-700">
            {output.sugerenciasMedicas.map((sugerencia, i) => (
              <li key={i}>{sugerencia}</li>
            ))}
          </ul>
        )}
      </Section>

      <Section icon={<AlertTriangle className="h-4 w-4" />} title="Limitaciones declaradas por la IA">
        <ul className="list-disc space-y-1 pl-5 text-gray-700">
          {output.limitaciones.map((limitacion, i) => (
            <li key={i}>{limitacion}</li>
          ))}
        </ul>
      </Section>

      <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
        <p className="font-medium">{output.disclaimer}</p>
        <p className="mt-2 text-xs text-amber-700">
          Modelo: {metadata.modelUsed} · Prompt: {metadata.promptVersion}
        </p>
      </div>
    </div>
  )
}
