# Edición guiada de la evaluación médica

Implementada sobre `feat/rediseno-flujo-consultas`, conservando las nueve decisiones clínicas y el recorrido existente. No se invocan modelos para editar.

## Interacciones

| Sección | Edición |
| --- | --- |
| Resumen clínico | Seleccionar un fragmento y corregirlo o quitarlo. El resto se conserva. |
| Datos y hallazgos | Estado informado / negado explícitamente / no informado por campo; listas por elemento y signos vitales separados. |
| Diferenciales | Mantener o excluir cada hipótesis con motivo, probabilidad cualitativa, fundamento y evidencia desplegables. Hipótesis propias identificadas como añadidas por el médico. |
| Clasificación y urgencia | Nivel, fundamento y alertas por elemento. |
| Conducta y pautas de alarma | Mantener, corregir, excluir con motivo o añadir elementos. |
| Preguntas faltantes | Pendiente, respondida o no corresponde; respuesta o motivo obligatorios. |
| Limitaciones | Vigente, aclarada durante la consulta o no corresponde; aclaración o motivo obligatorios. |
| Alcance de la IA | Original preservado y observación opcional del médico. |

Abrir una edición no resuelve la sección. **Confirmar cambios** valida los campos; **Cancelar edición** recupera la decisión confirmada. El descarte tiene motivo y confirmación separados. **Deshacer** conserva hasta veinte cambios durante la sesión; ese historial de deshacer no se promete después de recargar.

El borrador del formulario, la decisión confirmada y un eventual descarte pendiente se guardan por separado mediante la recuperación parcial existente. Navegar conserva los formularios. Después de recargar se abre primero una edición o un descarte pendiente. La comparación de versiones muestra también esos cambios sin confirmar.

**Usar en mi evaluación** ofrece selección y vista previa. Los diferenciales requieren elegir explícitamente provisional, confirmado o descartado para convertirse en diagnósticos. Se evitan duplicados por descripción normalizada y no se copian códigos de IA como verificados. Los campos con contenido requieren elegir entre agregar y reemplazar. La clasificación conserva su procedencia. Nada se copia automáticamente al aceptar una propuesta.

Las correcciones posteriores al análisis no regeneran otras propuestas, no cambian el resumen fuente ni actualizan la ficha administrativa.

## Contratos y migración

- `partial-review.v3` añade documentos tipados `guided` y `draft`, y `rejectionDraft` para un descarte sin confirmar. Conserva recuperación, vencimiento, versiones y protección de concurrencia existentes.
- `clinical-validation.v3` conserva `original` del servidor, decisión y texto final legible, y añade el documento guiado confirmado. Admite entornos con o sin resultado médico estructurado.
- El servidor comprueba referencias a los elementos del análisis original y genera el texto final. PostgreSQL comprueba el mismo contrato y representación; un borrador abierto impide la firma incluso mediante RPC directa.
- Firma, proyección del resultado médico, seguimiento, inmutabilidad, informe, PDF y contexto histórico usan la versión guardada. No se añaden tablas de contenido clínico ni cambia la retención de audio, transcripción o notas temporales.
- Se siguen leyendo y firmando los contratos v1/v2. Una edición histórica en texto se conserva; pasarla a controles exige elegir explícitamente partir del original y confirmar la sustitución.

Aplicar `supabase/migrations/202609270001_guided_review.sql` después de las migraciones anteriores. Es aditiva y crea `guided_review_activation` **desactivada**. El generador reproducible es `node scripts/generate-guided-contracts.mjs`; el SQL fuente está en `scripts/sql/guided-review.sql`.

Con recuperación parcial disponible y tras verificar el entorno, habilitar con una conexión administrativa:

```sql
update public.guided_review_activation set enabled = true where singleton;
```

La capacidad depende también de `ux04b_available()`. La incorporación al resultado médico requiere además `clinical_result_available()`. No desactivar durante revisiones v3 activas: se preservan, pero su guardado y firma quedarán bloqueados hasta reactivar. Los resultados ya firmados continúan siendo legibles.

La migración fue aplicada y registrada en Supabase local y, el **28 de septiembre de 2026**, en el proyecto Cloud vinculado. En Cloud se aplicaron también sus tres dependencias `202609260001`, `202609260002` y `202609260003`; el ensayo posterior confirmó que no quedan migraciones pendientes. Se habilitó `guided_review_activation` y se verificó `guided_review_available() = true` con recuperación parcial disponible.

La capacidad preexistente de resultado médico estructurado continúa desactivada en Cloud (`clinical_result_available() = false`): allí está disponible la edición guiada por secciones, pero no la incorporación al resultado estructurado ni su cierre conjunto con seguimiento. Las pruebas locales sí cubren ambos modos y restauran las capacidades al terminar. Las comprobaciones remotas consultaron funciones y metadatos; no constituyen una prueba clínica integrada ni de proveedores externos.

## Verificación

- `check-guided-review.mjs`: nueve documentos, representación TS/SQL, estados clínicos, exclusiones y motivos, referencias alteradas/duplicadas, recuperación de edición y descarte, bloqueo de firma incompleta.
- `check-guided-review-browser.mjs`: Chromium con datos ficticios y autenticación, APIs, PostgreSQL, firma y PDF locales reales. Recorre los nueve editores, recuperación tras recarga, cancelar/deshacer, incorporación explícita y duplicados; versiones atrasadas, respuesta de firma perdida y reintento; v3 con/sin resultado estructurado; anchos 1440/1024/390/320 y teclado/foco del modal.
- Regresiones: `check-ux04b-contract.mjs`, `check-evaluation-navigation.mjs`, `check-consultation-workspace.mjs`, SQL transaccional generado y `check-consultation-workspace-browser.mjs` con edición guiada desactivada. Este último cubre entradas A–H del recorrido anterior.
- `npm run lint`, `tsc --noEmit`, `npm run build`, `git diff --check`.

Resultados y capturas seleccionadas en `evidence/guided-review/`. Lint mantiene diez advertencias preexistentes y ningún error. No se verificaron proveedores externos de IA, transcripción ni codificación: la prueba guiada usa análisis ficticios; la regresión anterior simula sus respuestas y lo identifica expresamente. No se amplía esa evidencia a una validación real del proveedor.
