# Documentación de BataGris

## Contratos y planes vigentes

- [Consulta por voz](ux/VOICE_CONSULTATION.md): contrato activo `voice.v1`, junto con el README raíz y el código vigente.
- [Integración de pacientes y cuidadores](cuidador/README.md): CU-01/CU-02/CU-03 publicados. [CU-04](cuidador/CU-04_NOVEDADES_RESUMEN.md) implementado y publicado, con aceptación local y Cloud verificado: diario compartido, resumen por período, versiones y acceso médico dirigido. [Contratos CU-04](cuidador/evidence/cu-04/CONTRATOS.md), [evidencia](cuidador/evidence/cu-04/README.md), [publicación](cuidador/evidence/cu-04/PUBLICACION.md). [CU-05](cuidador/CU-05_FOTO_VOZ_COMPRENSION.md) con implementación publicada, Cloud y comprobación pública verificados; proveedor deshabilitado, foto y voz física pendientes de aceptación: [evidencia y límites](cuidador/evidence/cu-05/README.md). [Publicación CU-05](cuidador/evidence/cu-05/PUBLICACION.md). [CU-06](cuidador/CU-06_RECORDATORIOS.md) publicado y con Cloud verificado: Web Push y preferencias, con [evidencia propia](cuidador/evidence/cu-06/README.md), [operación](cuidador/evidence/cu-06/OPERACION.md) y entrega externa/física pendiente con despacho deshabilitado. [Publicación CU-06](cuidador/evidence/cu-06/PUBLICACION.md). CU-07 y posteriores pendientes; [traspaso CU-07](cuidador/CU-07_CONTINUIDAD.md).

El índice general que sigue contiene antecedentes de etapas previas. No usar sus descripciones de flujos anteriores como capacidades actuales sin contrastarlas con los contratos y el código vigentes.

## Qué es BataGris

BataGris es un sistema de **consulta médica asistida por IA** para consultorios. Capta la voz de la consulta (médico + paciente), la transcribe, estructura los datos clínicos y usa IA para generar salidas **orientativas**: score de triage, pautas de alarma, diagnósticos diferenciales sugeridos, preguntas faltantes, estudios sugeridos y resumen clínico estructurado.

> **Principio rector — Validación médica obligatoria**
>
> BataGris es un *Clinical Decision Support* **no autónomo**. La IA nunca es la fuente final de verdad clínica. Toda salida generada por IA debe ser revisada, editada, validada o rechazada por el profesional médico antes de integrarse a la historia clínica. El sistema **no diagnostica ni prescribe**.

## Estado actual

- **Etapa**: MVP / prototipo funcional. **No es una versión comercial** ni apta para uso clínico real sin supervisión.
- El prototipo previo generado con v0 (Next.js 15 + Firebase) fue auditado ([CURRENT_REPO_AUDIT.md](./CURRENT_REPO_AUDIT.md)) y su persistencia ya migró a Supabase: desde la Sesión 4 (2026-06-11) **Firebase fue eliminado del repo**. El desarrollo se valida contra Supabase local ([LOCAL_SUPABASE_SETUP.md](./LOCAL_SUPABASE_SETUP.md)); el flujo clínico legacy se rediseña a partir de la Sesión 5.
- Esta documentación define la dirección correcta para las próximas iteraciones.

## Stack objetivo

Next.js 16 · React · TypeScript · Tailwind · shadcn/ui · Supabase (Auth + Postgres + RLS) · OpenAI (transcripción y análisis estructurado) · Zod · Vercel. Detalle en [TECH_STACK.md](./TECH_STACK.md).

## Índice de documentos

| Documento | Contenido |
|---|---|
| [MVP_STRATEGY.md](./MVP_STRATEGY.md) | Objetivo, alcance, usuario inicial, definición de éxito |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Arquitectura objetivo, endpoints, separación de capas |
| [TECH_STACK.md](./TECH_STACK.md) | Stack elegido y justificación (incl. por qué Supabase) |
| [SUPABASE_MIGRATION_PLAN.md](./SUPABASE_MIGRATION_PLAN.md) | Plan de migración Firebase → Supabase |
| [DATA_MODEL.md](./DATA_MODEL.md) | Modelo de datos objetivo + SQL propuesto + datos sensibles |
| [AI_SYSTEM_DESIGN.md](./AI_SYSTEM_DESIGN.md) | Diseño del sistema de IA, schemas, prompt versioning |
| [AI_GUARDRAILS.md](./AI_GUARDRAILS.md) | Guardrails obligatorios de la IA, con ejemplos |
| [CLINICAL_SAFETY.md](./CLINICAL_SAFETY.md) | Riesgos clínicos y mitigaciones del MVP |
| [SECURITY_AND_PRIVACY.md](./SECURITY_AND_PRIVACY.md) | Datos sensibles, auth, RLS, secretos, política de audio |
| [SUPABASE_RLS_TEST_PLAN.md](./SUPABASE_RLS_TEST_PLAN.md) | Matriz de pruebas de aislamiento RLS (Sesión 3) y resultados |
| [LOCAL_SUPABASE_SETUP.md](./LOCAL_SUPABASE_SETUP.md) | Cómo levantar Supabase local, aplicar migraciones y configurar `.env.local` |
| [ROADMAP.md](./ROADMAP.md) | Roadmap por fases (0 a 5) |
| [CURRENT_REPO_AUDIT.md](./CURRENT_REPO_AUDIT.md) | Auditoría del repo actual, hallazgos por severidad |
| [DECISIONS.md](./DECISIONS.md) | Registro de decisiones técnicas (ADRs) |
| [NEXT_SESSIONS_PLAN.md](./NEXT_SESSIONS_PLAN.md) | Plan y prompts para próximas sesiones de implementación |

## Documentación auxiliar: grafo de conocimiento (`/graphify-out`)

En la raíz del repo existe `graphify-out/`, un **grafo de conocimiento del proyecto** generado con la herramienta *graphify* (2026-06-11): `graph.json` (618 nodos / 942 aristas: código, docs y configuración con detección de comunidades), `graph.html` (visualización navegable), `GRAPH_REPORT.md` (reporte con hubs de navegación) y `manifest.json` (hashes por archivo para regeneración incremental). Es **documentación auxiliar de solo lectura**, consistente con [ARCHITECTURE.md](./ARCHITECTURE.md) al momento de su generación; refleja el snapshot del prototipo y **queda desactualizado a medida que avanza la migración** (regenerarlo después de la migración a Supabase si se quiere mantener útil). No participa del build (`eslint`/`tsc` lo ignoran).

## Advertencias

- Este software es un prototipo en piloto ([ADR-034](./DECISIONS.md)): profesionales y familias invitadas cargan datos reales en producción. La evaluación clínica de [CLINICAL_SAFETY.md](./CLINICAL_SAFETY.md) y la revisión legal siguen pendientes.
- Las salidas de IA son orientativas, pueden contener errores y **requieren validación médica obligatoria**.
- "No informa" **nunca** se interpreta como "niega" o "ausente". Ver [AI_GUARDRAILS.md](./AI_GUARDRAILS.md).

## Rediseño UX/UI desktop y mobile

Ver [paquete UX](./ux/README.md): especificación de producto, implementación incremental,
estado por etapa, prompt para Codex y referencias visuales saneadas. UX-01 entrega la base visual y navegación;
la evidencia y las etapas pendientes están en el estado de implementación. No reemplaza los guardrails clínicos ni las decisiones de privacidad vigentes.
