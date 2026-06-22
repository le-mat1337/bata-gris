# Diseño del sistema de IA

## Principios

- **Modelos de terceros** (OpenAI). **No fine-tuning, no modelos propios** en el MVP.
- La IA cumple tres funciones separadas, cada una gateada por confirmación del médico:
  1. **Transcripción** (audio → texto).
  2. **Estructuración clínica** (texto corregido → datos estructurados).
  3. **Análisis clínico orientativo** (datos confirmados → triage, alarmas, diferenciales, preguntas faltantes).
- Todo output de IA se valida con **Zod** antes de mostrarse o persistirse.
- Todo output de IA lleva metadata: `modelUsed`, `promptVersion`, timestamp.
- Lenguaje siempre orientativo: "diagnóstico diferencial sugerido", "requiere validación médica", nunca "el paciente tiene" ni "prescribir". Ver [AI_GUARDRAILS.md](./AI_GUARDRAILS.md).

## 1. Transcripción → resumen clínico (minimización legal, Sesión 8)

- Entrada: audio webm del browser (consulta hablada en español).
- Modelo: OpenAI transcription, `language: "es"`, con prompt de contexto médico rioplatense (términos coloquiales: "dolor de panza", "falta de aire").
- Salida: texto plano **efímero**. La transcripción literal **NO se persiste** ([ADR-017](./DECISIONS.md)): vive solo en el estado del cliente para ayudar al médico a redactar un **resumen clínico**.
- El audio no se persiste por defecto.
- **Resumen clínico**: el médico convierte la transcripción efímera en un resumen NO literal (sin citas textuales ni log conversacional), opcionalmente asistido por IA vía `POST /api/clinical-summary` (`lib/prompts/clinical-summary.v1.ts`, **no persiste nada**). Recién el resumen confirmado se guarda en `consultations.clinical_summary` (`PATCH /api/consultations/[id]/summary` → estado `summarized`). El resumen es la única entrada clínica persistida y el insumo del análisis.

## 2. Estructuración clínica

- Entrada: el **resumen clínico** confirmado por el médico (`clinical_summary`). Ya no la transcripción literal (deprecada desde la Sesión 8).
- Mecanismo: `generateObject` (Vercel AI SDK) con schema Zod.
- Reemplaza la heurística por keywords del prototipo (`lib/transcription.ts`), que es frágil y confunde "niega" con "no informa".
- Regla central: cada campo clínico es un objeto con estado explícito, no un string con default mágico:

```ts
type CampoClinico<T> =
  | { estado: "informado"; valor: T }
  | { estado: "negado_explicitamente" }   // "no soy alérgico a nada"
  | { estado: "no_informado" }            // no se mencionó en la consulta
```

"no_informado" ≠ "negado_explicitamente". Esta distinción es **innegociable** (principio #3 del producto).

## 3. Análisis clínico — Output objetivo

> **Implementado (Sesión 6, 2026-06-11; entrada migrada en Sesión 8)** en `lib/schemas/clinical-analysis.ts` + `lib/prompts/clinical-analysis.v2.ts` + `POST /api/clinical-analysis`. La estructuración (paso 2) y el análisis (paso 3) se generan en **una única llamada** `generateObject` sobre el **resumen clínico** confirmado (estado `summarized`; ya no la transcripción literal): el modelo devuelve `{ structuredData, analysis }` y el servidor agrega `metadata` (`promptVersion`, `modelUsed`). Diferencia con el sketch de abajo: los datos extraídos usan `CampoClinico<T>` en TODOS los campos (no `string | null`), y se persisten en `consultations.structured_data` (solo la estructuración) y `consultations.ai_output` (objeto completo con metadata). El shape de abajo se mantiene como referencia de diseño; el contrato real es el schema Zod.

```ts
{
  resumenClinico: string;
  datosExtraidos: {
    motivoConsulta: string;
    sintomas: string[];
    antecedentes: string[];
    alergias: string | null;          // null = no informado (riesgo, no ausencia)
    medicacionActual: string | null;  // idem
    signosVitales?: {
      temperatura?: string;
      frecuenciaCardiaca?: string;
      presionArterial?: string;
      saturacionOxigeno?: string;
    };
  };
  triage: {
    nivel: "bajo" | "moderado" | "alto" | "emergencia";
    scoreNumerico: 1 | 2 | 3 | 4;
    fundamento: string;
    redFlags: string[];
  };
  diagnosticosDiferenciales: {
    nombre: string;
    cie10?: string;                   // opcional; sin validar contra catálogo en MVP → mostrar como "a verificar"
    probabilidad: "baja" | "media" | "alta";
    fundamento: string;
    evidenciaAFavor: string[];
    evidenciaEnContra: string[];
  }[];
  pautasAlarma: string[];
  preguntasFaltantes: string[];
  sugerenciasMedicas: string[];      // estudios/conductas a considerar; NUNCA fármacos con dosis
  limitaciones: string[];            // siempre no vacío: la IA debe declarar sus límites
}
```

Notas de diseño:

- **Probabilidades cualitativas** (`baja | media | alta`), no porcentajes numéricos: el modelo no está calibrado y un número transmite falsa precisión.
- **Triage orientativo**, no instrumento validado (no es ESI ni Manchester). La UI debe etiquetarlo como orientativo.
- `evidenciaAFavor` / `evidenciaEnContra` fuerzan al modelo a fundamentar y le dan al médico material revisable.
- `preguntasFaltantes` y `limitaciones` convierten la incertidumbre en output útil en vez de esconderla.
- El schema Zod usa enums cerrados y rechaza campos extra (`.strict()`); si el JSON no valida, se descarta (no se muestra parcial).

## 4. Validación médica por sección (Sesión 7)

> **Implementado (2026-06-11)** en `lib/schemas/clinical-validation.ts` + `PATCH /api/consultations/[id]/validate` + `components/consultations/clinical-validation-panel.tsx`. Cierra el ciclo: ninguna salida IA es final hasta que el médico la firma.

- El médico revisa cada una de las 9 secciones del análisis (`resumenClinico`, `datosClinicosEstructurados`, `triage`, `diagnosticosDiferenciales`, `pautasAlarma`, `preguntasFaltantes`, `sugerenciasMedicas`, `limitaciones`, `disclaimer`) y la **acepta tal cual, la edita (texto) o la rechaza con motivo obligatorio**. No se puede confirmar con secciones pendientes.
- Al confirmar se persiste `doctor_validated_output` (versión `clinical-validation.v1`, shape en [DATA_MODEL.md](./DATA_MODEL.md)) + `validation_notes` + `validated_at`, y `status` pasa a `validated`.
- **`ai_output` es inmutable**: el servidor reconstruye el `original` de cada sección desde la DB (el cliente solo manda decisiones) y el update de validación no incluye `ai_output`. Siempre se puede reconstruir qué generó la IA vs. qué firmó el médico.
- La metadata del request (`sourceAiMetadata`) debe coincidir con `ai_output.metadata`: el médico valida exactamente la versión guardada.
- Sin regeneración: una consulta `ai_generated` no vuelve a llamar a la IA ni se re-valida una `validated`.

## Prompt versioning

- Los prompts viven en `lib/prompts/` como módulos versionados (`clinical-analysis.v1.ts`, `.v2.ts`, ...).
- Cada llamada registra `promptVersion` y `modelUsed` en la consulta.
- Cambiar un prompt = nueva versión, nunca editar una versión publicada. Permite comparar outputs entre versiones con los casos ficticios de prueba.
- Excepción consciente del MVP/prototipo (ADR-015): mientras `clinical-analysis.v1` estuvo desactualizada se la editó en su lugar (modelo + refuerzo de guardrails). **Desde la Sesión 8 (ADR-017) rige la regla de versión inmutable**: el cambio de insumo (transcripción → resumen clínico) abrió `clinical-analysis.v2`, y `v1` se conserva intacta para trazabilidad de outputs históricos. Todo cambio se revisa contra `AI_GUARDRAILS.md`.

## Metadatos a guardar por cada generación

| Campo | Ejemplo |
|---|---|
| `modelUsed` | `gpt-5.4-mini` (ID exacto, no alias) |
| `promptVersion` | `clinical-analysis.v2` (v1 = legacy, sobre transcripción) |
| `createdAt` | timestamp |
| Tipo de paso | `transcription` / `structuring` / `analysis` (vía audit log) |

## Limitaciones conocidas (documentar en UI y docs)

- La transcripción puede fallar con acentos, superposición de voces, ruido o conectividad pobre.
- El modelo puede omitir diagnósticos relevantes o inventar datos no dichos (alucinación) — por eso la validación por sección es obligatoria.
- Los códigos CIE-10 no están validados contra un catálogo en el MVP.
- El triage no está clínicamente validado.
- Sin acceso a guías clínicas curadas (sin RAG en MVP): el conocimiento es el del modelo, con su fecha de corte.
- Diseñado para consulta ambulatoria en Argentina; no validado para otros contextos.
