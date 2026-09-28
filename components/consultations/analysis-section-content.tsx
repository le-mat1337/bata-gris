import { Badge } from "@/components/ui/badge"
import { AlertTriangle } from "lucide-react"
import type {
  CampoClinico,
  ClinicalAnalysis,
  StructuredClinicalData,
  TriageLevel,
} from "@/lib/schemas/clinical-analysis"
import type { SectionKey } from "@/lib/schemas/clinical-validation"
import { FIELD_LABELS, VITAL_LABELS } from "@/lib/consultations/section-text"

/**
 * Render del contenido ORIGINAL de cada sección del análisis IA (Sesión 7;
 * reemplaza al ai-output-summary de solo lectura de Sesión 6). Compartido por
 * la pantalla de validación (ai_generated) y la vista validada (validated).
 *
 * Reglas de copy (docs/AI_GUARDRAILS.md):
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

export function AiBadge() {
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
      {label}: no informado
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

function StructuredDataContent({ structuredData }: { structuredData: StructuredClinicalData }) {
  const vitales = structuredData.signosVitales
  const contextuales = structuredData.datosContextuales
  return (
    <div className="space-y-3">
      <p className="text-sm text-amber-800">
        Los datos no informados requieren revisión; no equivalen a una ausencia confirmada.
      </p>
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
          {contextuales.generoMencionado ? (
            <span className="text-gray-700">Género mencionado: {contextuales.generoMencionado}</span>
          ) : (
            <MissingInfo label="Género" />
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
    </div>
  )
}

function TriageContent({ triage }: { triage: ClinicalAnalysis["analysis"]["triage"] }) {
  return (
    <>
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
    </>
  )
}

function DiferencialesContent({
  diferenciales,
}: {
  diferenciales: ClinicalAnalysis["analysis"]["diagnosticosDiferenciales"]
}) {
  if (diferenciales.length === 0) {
    return (
      <p className="text-gray-500">
        No surgen diferenciales sugeridos del material disponible; requiere validación médica.
      </p>
    )
  }
  return (
    <>
      {diferenciales.map((dx, i) => (
        <div key={i} className="rounded-md border bg-gray-50 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-gray-900">{dx.nombre}</span>
            <Badge variant="outline">probabilidad {dx.probabilidad}</Badge>
            {dx.cie10 && !/a verificar/i.test(dx.cie10) && (
              <Badge variant="outline">CIE-10 a verificar: {dx.cie10}</Badge>
            )}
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
      ))}
    </>
  )
}

function ListContent({ items, emptyLabel }: { items: string[]; emptyLabel: string }) {
  if (items.length === 0) {
    return <p className="text-gray-500">{emptyLabel}</p>
  }
  return (
    <ul className="list-disc space-y-1 pl-5 text-gray-700">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  )
}

/** Contenido original (tal como lo generó la IA) de una sección dada. */
export function AnalysisSectionContent({
  sectionKey,
  analysis,
}: {
  sectionKey: SectionKey
  analysis: ClinicalAnalysis
}) {
  const output = analysis.analysis
  switch (sectionKey) {
    case "resumenClinico":
      return <p className="whitespace-pre-wrap text-gray-700">{output.resumenClinico}</p>
    case "datosClinicosEstructurados":
      return <StructuredDataContent structuredData={analysis.structuredData} />
    case "triage":
      return <TriageContent triage={output.triage} />
    case "diagnosticosDiferenciales":
      return <DiferencialesContent diferenciales={output.diagnosticosDiferenciales} />
    case "pautasAlarma":
      return (
        <ListContent
          items={output.pautasAlarma}
          emptyLabel="Sin pautas de alarma sugeridas; requiere validación médica."
        />
      )
    case "preguntasFaltantes":
      return (
        <ListContent
          items={output.preguntasFaltantes}
          emptyLabel="La IA no señaló preguntas faltantes; revisar igualmente."
        />
      )
    case "sugerenciasMedicas":
      return (
        <ListContent
          items={output.sugerenciasMedicas}
          emptyLabel="No surgen estudios o conductas sugeridos del material disponible; requiere validación médica."
        />
      )
    case "limitaciones":
      return <ListContent items={output.limitaciones} emptyLabel="—" />
    case "disclaimer":
      return <p className="whitespace-pre-wrap font-medium text-amber-800">{output.disclaimer}</p>
  }
}
