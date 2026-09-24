# Seguridad clínica

Riesgos clínicos del producto y mitigaciones a nivel MVP. Complementa [AI_GUARDRAILS.md](./AI_GUARDRAILS.md) (reglas de la IA) — acá el foco es el daño potencial al paciente y cómo se reduce.

## Riesgos y mitigaciones

| # | Riesgo | Descripción | Mitigación MVP |
|---|---|---|---|
| 1 | **Automation bias** | El médico tiende a aceptar lo que sugiere el sistema sin cuestionarlo | Validación por sección (aceptar/editar/rechazar), badges "Generado por IA", evidencia en contra visible en cada diferencial, sin auto-aceptar |
| 2 | **Mala transcripción** | Error de transcripción ("no tiene alergia" → "tiene alergia") propaga datos clínicos falsos | Transcripción efímera; resumen clínico revisado y confirmado por el médico antes del análisis (ADR-017). No se conserva la transcripción original |
| 3 | **Omisión de alergias** | Sugerencias sin saber alergias → riesgo de reacción grave | "No informa" se marca como información faltante con advertencia; sin sugerencias farmacológicas en MVP |
| 4 | **Omisión de medicación actual** | Interacciones no detectables | Igual que #3: campo faltante = riesgo visible, no ausencia |
| 5 | **Pacientes pediátricos** | Dosis, diferenciales y red flags distintos; el modelo puede aplicar lógica de adulto | Edad como dato prioritario; si falta, va a `preguntasFaltantes`; sin sugerencias farmacológicas; caso pediátrico incluido en tests ficticios |
| 6 | **Pacientes geriátricos** | Polifarmacia, presentaciones atípicas | Idem #5; `limitaciones` debe mencionarlo cuando la edad sea avanzada o desconocida |
| 7 | **Embarazo** | Sugerencias inseguras en embarazo no informado | "No informa embarazo" nunca habilita sugerencias farmacológicas; advertencia explícita en mujeres en edad fértil |
| 8 | **Dialectos / acento** | Transcripción degradada con acentos regionales o términos coloquiales | Prompt de transcripción con contexto rioplatense; diccionario coloquial→médico como apoyo visible (no silencioso); revisión obligatoria |
| 9 | **Conectividad** | Corte a mitad de consulta → pérdida de audio o estado inconsistente | Estados explícitos y errores visibles; solo el resumen confirmado se persiste. Audio/transcripción no se recuperan al recargar. UX-04B recupera revisiones pendientes donde está habilitada y vigente; continuidad de draft por mismo ID/paciente implementada en UX-02 y reprobada localmente en UX-06 |
| 10 | **CIE-10 inválido** | El modelo inventa códigos | CIE-10 opcional y marcado "a verificar" en UI; sin validación de catálogo en MVP (documentado como limitación) |
| 11 | **Sugerencias terapéuticas inseguras** | Fármacos/dosis incorrectos | **Eliminadas del schema**: el MVP no genera tratamiento farmacológico (el prototipo viejo sí lo hacía — corregido en el diseño nuevo) |
| 12 | **Diagnóstico diferencial incompleto** | El modelo omite el diagnóstico real → falsa tranquilidad | UI presenta la lista como "sugerencias, no exhaustivas"; `limitaciones` siempre presente; el médico mantiene responsabilidad diagnóstica plena |
| 13 | **Uso fuera de Argentina sin validación** | Epidemiología, coberturas y terminología distintas | Documentado como fuera de alcance; no se distribuye fuera del piloto |

## Mitigaciones transversales del MVP

- **Revisión médica obligatoria** en cada paso; la IA nunca encadena pasos sola.
- **Resumen clínico revisado y confirmado**; audio y transcripción efímeros, sin conservación de la original (ADR-017).
- **Campos faltantes visibles** como advertencia (nunca defaults silenciosos).
- **Output IA separado del output validado** (`ai_output` vs `doctor_validated_output`).
- **Auditoría mínima**: audit log append-only de cada acción sobre la consulta.
- **Prompt versioning**: cambios de prompt trazables y comparables.
- **Testing con casos ficticios** antes de cualquier contacto con datos reales, incluyendo casos trampa (alergia no informada, embarazo no informado, pediátrico, geriátrico, red flags enterradas en relato banal).
- **No usar como sistema de emergencias** ni como triage autónomo.
- **No usar por pacientes directamente**: herramienta exclusiva del médico.
- **Disclaimer permanente en UI**: prototipo, salidas orientativas, validación médica obligatoria.

## Límite de responsabilidad del sistema

BataGris es soporte a la decisión clínica **no autónomo**. La decisión diagnóstica y terapéutica es siempre del médico tratante. El sistema debe hacer imposible (por diseño de schema, prompts y UI) presentar sus salidas como decisión clínica final.

## Continuidad UX-04B (ADR-022)

Autosave y recuperación de revisión pendiente implementados con pruebas por capas, pero no
habilitados: D22-04 bloquea activación. La app actual sigue sin recuperar revisión tras cierre.
Cuando se habilite, recuperar no equivale a validar: consulta `ai_generated`, nueve decisiones
válidas, previa local y confirmación explícita contra generación/versión/original. Un conflicto
conserva local y exige comparación; si otra pestaña validó se muestra el resultado realmente guardado.
No hay nueva IA, prescripción, regeneración, aceptación masiva ni almacenamiento de audio/transcripción.
Ver [alcance comprobado y límites](ux/evidence/ux-04b/implementacion/README.md).

## Ampliación del resultado médico (2026-09-23)

`clinical-validation.v2` distingue diagnósticos médicos de diferenciales IA. Aceptar diferenciales no crea diagnósticos; una lista vacía es válida. El triage final requiere selección y fundamento o ausencia explícita; conservar el triage IA requiere aceptar esa sección y mantener nivel/fundamento iguales. Los rechazos no aportan contenido final.

Las indicaciones son texto libre escrito por el médico (incluida medicación), sin receta electrónica ni prescripción IA. No se modifica el prompt ni el modelo. Las observaciones longitudinales y los códigos verificados se rechazan mientras no exista su resolución autorizada. Ver [estado y límites](ux/CONTINUIDAD_CLINICA.md).

## Continuidad y cierre — ampliación 2026-09-23

Las nueve decisiones se complementan con resultado médico v2, triage final explícito y diagnósticos propios. La evolución exige declaración y referencias seleccionadas. El cierre operativo guarda versiones independientes; el documento para paciente solo contiene las secciones elegidas. Citas sin hora son propuestas de control. Cuidador con autorización, alcance y revocación; destinatario corregido con motivo sin cambiar ficha. Correo normal desactivado, sin encolado. Las pruebas OMS/correo usan fixtures y no acreditan operación real. [Matriz y evidencia](ux/CONTINUIDAD_CLINICA.md).
