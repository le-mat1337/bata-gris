# Flujo vigente de consulta

Desde el rediseño `voice.v1`, consultar [VOICE_CONSULTATION.md](VOICE_CONSULTATION.md) y [su evidencia](evidence/voice/README.md). Los planes UX anteriores, continuidad y registro único que siguen abajo son históricos; no se exige retrocompatibilidad.

**Rework integral de UX/UI en curso (21/10/2026).** Relevamiento de todas las vistas, mockups con antes, después y porqué, y aprobación vista por vista antes de implementar. Ver [rework](rework/README.md) y [ADR-028](../DECISIONS.md).

La [integración de pacientes y cuidadores](../cuidador/README.md) tiene su propio programa CU-00 a CU-09, publicado en su totalidad según [su estado](../cuidador/ESTADO.md). No confundirlo con la continuidad clínica histórica descrita más abajo.

La identidad visual vigente es la **opción C, índigo y lavanda**, con una identidad común para todo el producto y colores propios para estados y prioridades. [Guía de color](VISUAL_COLORS.md) · [Evidencia de implementación](evidence/indigo/README.md).

La [comparación de tres alternativas](evidence/color-directions/index.html) documenta la elección del usuario y conserva la referencia anterior como evidencia histórica.

---

# Rediseño de experiencia de BataGris

> 2026-09-28: [registro único implementado](SINGLE_RECORD.md), con [evidencia](evidence/single-record/README.md). ADR-024 sustituye las nueve decisiones únicamente para nuevas consultas `record.v1`; los recorridos anteriores conservan sus contratos. Activación independiente deshabilitada por defecto.

> Actualización 2026-09-23: consultar la [matriz de continuidad clínica](CONTINUIDAD_CLINICA.md) para el alcance nuevo y su verificación. La recuperación UX-04B fue activada en producción según evidencia del 21/09; las notas anteriores sobre ausencia de recuperación son históricas. Cada entorno y las escrituras v2 requieren comprobación propia.

Especificación preparada el 2026-09-16 a partir del análisis de `main` en
`934a1335bc32c673b55927fb3e134dc1af6de6c4` y de tres referencias HTML provistas por la CEO.

Este paquete documenta la experiencia objetivo. **UX-01, UX-02, UX-03, UX-04A y UX-05 tienen implementación y evidencia local**;
UX-04B tiene [reglas de producto aceptadas y ejecución local autorizada](../DECISIONS.md#adr-022-revisión-parcial-recuperable-y-retención-acotada--ux-04b) desde el 2026-09-18; tiene implementación y pruebas por capas; D22-04 bloquea activación. UX-06 ejecutó la verificación local y correcciones, con [matriz y límites](evidence/ux-06/README.md). Consultar el estado antes de atribuir capacidades al producto.
La auditoría inicial fue de código y HTML/CSS/JavaScript; no incluyó una prueba navegada,
mediciones de rendimiento ni pruebas con médicos. Las hipótesis visuales requieren verificación.

## Orden de lectura

1. [Especificación de producto](PRODUCT_UX_SPEC.md): requisitos y decisiones de experiencia.
2. [Plan de implementación](IMPLEMENTATION_PLAN.md): etapas, dependencias y aceptación.
3. [Estado de implementación](IMPLEMENTATION_STATUS.md): punto de reanudación y decisiones pendientes.
4. [Prompt para Codex](CODEX_PROMPT.md): instrucciones para ejecutar una etapa.
5. [Referencias visuales](references/README.md): alcance y modificaciones de los adjuntos.

Antes de implementar, leer también `CLAUDE.md`, el README raíz, `docs/DECISIONS.md`,
`docs/AI_GUARDRAILS.md`, `docs/CLINICAL_SAFETY.md`, `docs/SECURITY_AND_PRIVACY.md` y
los schemas/endpoints de la etapa. Este paquete no reemplaza los guardrails clínicos.

## Alcance de esta rama

La rama de especificación aportó documentación y referencias saneadas. La implementación UX-01
en `feat/ux-01-base-navegacion` suma base visual, shell protegido, Inicio, Consultas, Métricas y
consulta representativa. Conserva contratos, base de datos y dependencias; no incluye despliegues.
Ver [evidencia UX-01](evidence/ux-01/README.md). UX-02 continúa desde `9ef8222` en
`feat/ux-02-continuidad-borradores`: reabre drafts, protege trabajo temporal y reconcilia
transiciones sin nueva persistencia. Ver [evidencia UX-02 y límites](evidence/ux-02/README.md).

UX-03 agrega modalidades explícitas, audio robusto y transcripción con formato coherente,
sin persistencia nueva. Ver [evidencia UX-03 y límites](evidence/ux-03/README.md).

## Uso

En una sesión de Codex con esta rama como base, pegar el bloque de `CODEX_PROMPT.md`.
UX-06 tiene evidencia local y verificaciones externas pendientes. UX-04B está autorizada para desarrollo y pruebas locales; la implementación está preparada con [pruebas y límites](evidence/ux-04b/implementacion/README.md). D22-04 sigue pendiente: la recuperación no está habilitada ni probada de forma integrada contra persistencia real. Al finalizar una etapa, registrar evidencia y actualizar
`IMPLEMENTATION_STATUS.md`; la siguiente sesión ejecuta la primera etapa pendiente con
sus dependencias completas. No implementar todo el plan en una sola ejecución.

## Documentación histórica

Hay pasajes antiguos que mencionan persistencia de transcripciones, ausencia de entorno
cloud o ausencia total de service role. Para el comportamiento vigente, contrastar los ADRs
posteriores (especialmente ADR-017), seguridad/privacidad actual, migraciones y código.
No restaurar comportamientos legacy por seguir un comentario desactualizado. Si dos reglas
vigentes realmente se contradicen, documentar el conflicto y aislar esa parte del trabajo.

UX-05 agrega gestión explícita de pacientes, historial paginado y métricas sin ceros por error.
Ver [evidencia UX-05 y límites](evidence/ux-05/README.md).
