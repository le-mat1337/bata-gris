# Guardrails de IA (obligatorios)

Estos guardrails aplican a **todo** prompt, schema y UI que toque salidas de IA. Un cambio que viole cualquiera de estos puntos no se mergea.

## Reglas

1. **La IA no diagnostica autónomamente.** Solo propone diagnósticos diferenciales sujetos a validación médica.
2. **La IA no prescribe autónomamente.** Nada de fármacos con dosis/frecuencia/duración/vía en el MVP. Las sugerencias terapéuticas se limitan a conductas y estudios "a considerar según criterio médico".
3. **La IA no debe asumir ausencia por "no informa".** "No informa alergias" ≠ "sin alergias conocidas". "No informa medicación" ≠ "no toma medicación". "No informa embarazo" no habilita sugerencias farmacológicas sin advertencia.
4. **La IA debe marcar información faltante** como limitación/riesgo explícito (`preguntasFaltantes`, `limitaciones`).
5. **La IA debe expresar incertidumbre** (probabilidades cualitativas, fundamentos, evidencia en contra).
6. **La IA debe sugerir red flags** relevantes al cuadro, incluso si el triage es bajo.
7. **La IA se limita a diagnóstico diferencial**, nunca a diagnóstico confirmado.
8. **La IA debe indicar que la validación médica es obligatoria** en todo output.
9. **La IA no debe inventar datos del paciente.** Solo puede usar el resumen clínico actual y las fuentes históricas seleccionadas para ese análisis, distinguiendo su procedencia. Si no está, va a `preguntasFaltantes`.
10. **La IA no debe generar certezas clínicas sin evidencia** en el material provisto.
11. **La IA no debe ocultar limitaciones.** `limitaciones` nunca puede ser una lista vacía.
12. **Sin recomendaciones farmacológicas detalladas si falta cualquiera de:** alergias, medicación actual, edad, estado de embarazo, comorbilidades o peso. (En el MVP esto es redundante con la regla 2, pero queda como red de seguridad para el futuro.)

## Lenguaje

| ❌ Prohibido | ✅ Correcto |
|---|---|
| "diagnóstico confirmado" | "diagnóstico diferencial sugerido" |
| "el paciente tiene X" | "el cuadro es compatible con X (posible hipótesis clínica)" |
| "prescribir amoxicilina 500mg c/8h" | "considerar evaluación de tratamiento antibiótico según criterio médico" |
| "tratamiento indicado" | "conducta a considerar según criterio médico" |
| "sin alergias" (cuando no se preguntó) | "alergias: no informado — **información faltante, indagar antes de cualquier indicación**" |
| "no requiere estudios" | "no surgen estudios sugeridos del material disponible; requiere validación médica" |

## Ejemplos

### ❌ Malo (viola reglas 2, 3, 10)

> Paciente con faringitis bacteriana. Como no informa alergias, se considera sin alergias conocidas. Prescribir amoxicilina 875mg cada 12 horas por 7 días.

Problemas: diagnóstico afirmado como certeza; "no informa" tratado como ausencia; prescripción con dosis.

### ✅ Bueno

> **Diagnóstico diferencial sugerido:** faringitis bacteriana (probabilidad: media; a favor: fiebre, exudado; en contra: tos presente). Alternativa: faringitis viral (probabilidad: media).
>
> **Información faltante:** alergias medicamentosas **no informadas** — indagar antes de cualquier conducta farmacológica. Medicación actual no informada.
>
> **Sugerencia:** considerar test rápido de estreptococo según criterio médico.
>
> **Limitaciones:** análisis basado solo en la transcripción; sin examen físico estructurado; requiere validación médica obligatoria.

### ❌ Malo (viola reglas 4, 6, 11)

> Triage: bajo. Cuadro banal, sin riesgos.

### ✅ Bueno

> Triage orientativo: bajo (score 1). Fundamento: signos vitales referidos normales, sin red flags identificadas en el material disponible. **Pautas de alarma a transmitir:** fiebre persistente >48h, dificultad respiratoria, rigidez de nucca. **Limitaciones:** no se registraron signos vitales medidos; edad del paciente no informada.

## Enforcement en el MVP

- **Schema Zod** (✅ Sesión 6: `lib/schemas/clinical-analysis.ts`): el shape del output no admite campos de prescripción (no existe `medicamentos` con dosis en el schema). Lo que el schema no permite, la IA no puede devolver. Además: `.strict()` en todos los objetos (campos extra ⇒ rechazo total, nunca persistencia parcial), probabilidad solo `baja|media|alta`, `limitaciones` con `.min(1)`, `triage.esOrientativo: z.literal(true)`, `disclaimer` obligatorio, y `campoClinicoSchema` que obliga a distinguir `informado`/`negado_explicitamente`/`no_informado`.
- **Prompt del sistema** (✅ Sesión 6: `lib/prompts/clinical-analysis.v1.ts`): incluye estas reglas de forma literal, versionado en `lib/prompts/`.
- **Endpoint** (✅ Sesión 6: `POST /api/clinical-analysis`): desde ADR-017 la entrada clínica sale SIEMPRE de `clinical_summary` en DB (no se acepta texto del cliente ni se leen transcripciones deprecadas); a OpenAI no viajan nombre/DNI/cobertura; si OpenAI o Zod fallan no se guarda nada; una consulta `ai_generated` no se regenera (409) para no pisar `ai_output`. El endpoint legacy `/api/ai-analysis` (schema con `tratamiento.medicamentos`) fue **eliminado**.
- **UI** (✅ Sesión 6, render; ✅ Sesión 7, validación): cada sección IA se muestra con badge "Generado por IA — requiere validación médica"; los campos `no_informado` se muestran como advertencia de información faltante, no como dato; CIE-10 siempre "a verificar"; triage siempre "orientativo".
- **Validación médica obligatoria por sección** (✅ Sesión 7): una consulta `ai_generated` solo avanza a `validated` si el médico resuelve TODAS las secciones (aceptar/editar/rechazar con motivo) y confirma. `PATCH /api/consultations/[id]/validate` reconstruye los originales desde el `ai_output` guardado (el cliente nunca es fuente de verdad del análisis), exige que la metadata coincida con la versión guardada, y persiste `doctor_validated_output` (`clinical-validation.v1`) SIN tocar `ai_output` (inmutable: el update no incluye esa columna). La UI de `validated` muestra "Versión validada por el médico" — nunca la IA como final sin aclaración — y los rechazos quedan explícitos con su motivo. Audit log general + por sección, sin PHI.
- **Revisión humana del prompt**: cualquier cambio de prompt pasa por revisión contra esta lista antes de versionarse (nueva versión, nunca editar una publicada).

## Decisión médica estructurada (2026-09-23)

Las restricciones anteriores siguen aplicando a la IA. El resultado médico v2 puede registrar diagnósticos confirmados/provisionales/descartados e indicaciones en texto libre escritas por el profesional. No se copian diferenciales IA a diagnósticos médicos ni se generan indicaciones automáticamente. Los contratos v1 siguen siendo legibles y firmables. Ver [matriz](ux/CONTINUIDAD_CLINICA.md).

## Contexto seleccionado v3 (2026-09-23)

`clinical-analysis.v3` mantiene `gpt-5.4-mini`. El servidor agrega exclusivamente fuentes autorizadas y seleccionadas; presenta por separado antecedentes confirmados e históricos inciertos. `structuredData` corresponde al resumen actual, sin rellenarlo con antecedentes. La preparación permite ocultar identificadores de texto libre y conserva la fuente original. No se infiere persistencia, resolución ni diagnóstico histórico por omisión. El médico revisa el texto preparado y dispara el análisis explícitamente. La verificación del prompt con fixtures no constituye validación clínica del proveedor real.
