# Rediseño integrado de consultas

Base: main, 26 septiembre 2026. Referencias: siete imágenes aportadas en la solicitud.

## Inspección

- `/consultations/new` crea un draft; `/consultations/[id]` resuelve el estado autorizado con sesión/RLS.
- `new-consultation-flow`, `voice-recorder`, `clinical-summary-review`: material en memoria, resumen persistido por PATCH summary. La edición del resumen debe enviar la versión observada por el cliente.
- Contexto: `clinical_history` y `clinical_context_save` resuelven fuentes del mismo paciente/médico, versiones firmadas, exclusiones literales y snapshots. La selección inicial es vacía; la ficha administrativa no forma parte del contexto.
- Análisis explícito por POST clinical-analysis; reconciliación de respuestas inciertas existente. Las nueve decisiones se validan por `reviewRequest` y el servidor.
- Revisión parcial: `usePartialReview`, tokens de generación/versión, expiración y conflictos. Capacidades v2 dependen de activación real de la base.
- Firma: `ux04b_validate`, proyección clínica y auditoría atómicas; resultados anteriores v1/v2 inmutables.
- Pacientes: QuickPatient, PatientDataModal, PatientHistoryModal, NewPatientModal; versiones administrativas independientes.
- Informe: final-report, PDF autenticado desde lo guardado. Operaciones de episodios y cierre independientes disponibles según capacidad.

## Bloques

1. Entrada modal, inicio idempotente y espacio 3 etapas con ficha lateral reutilizada.
2. Registro, propuestas concurrentes/undo, revisión editable, selección/preparación de antecedentes y coordinación guardar/analizar.
3. Grupos de evaluación, nueve decisiones, resultado médico, seguimiento recuperable y firma atómica, vista final.
4. Contratos/SQL, pruebas integradas ficticias, lint/types/build, verificación visual y limitaciones externas.

No se amplía la retención de audio, transcripción ni notas. No se activan capacidades remotas ni se despliega este cambio automáticamente.

## Implementación

- Entrada con búsqueda diferida/cancelable, verificación de identidad, alta reutilizada sin superponer modales e inicio explícito sin identificar. La entrada desde Pacientes continúa directamente al registro.
- Espacio de tres etapas con ficha administrativa independiente, historial, acciones de consulta secundarias y barra de acciones. En escritorio la ficha ocupa aproximadamente 27%; en pantallas intermedias/móviles se despliega mediante «Paciente».
- Grabación con consentimiento, estado real, pausa/reanudación y reintento conservando audio. Notas y síntesis directa usan el mismo editor de revisión. Volver o cambiar de grupo conserva el trabajo en memoria.
- Propuestas asistidas con control de edición concurrente, comparación, reemplazo explícito, descarte y deshacer. Resumen guardado y contenido temporal tienen estados diferentes.
- Antecedentes en modal: selección explícita inicial vacía, paginación, búsqueda/período sobre el historial cargado, fuentes diferenciadas y preparación visible con exclusiones literales. La fuente original permanece intacta. No se promete anonimización automática.
- Guardado coordinado del resumen con versión observada, contexto autorizado y análisis. Si falla una operación, se conserva lo confirmado y se reconcilia antes de repetir.
- Nueve decisiones clínicas distribuidas en cuatro grupos. Diagnósticos y clasificación final requieren acciones médicas explícitas. Campos del resultado y sugerencias aparecen juntos. Recuperación parcial existente, vista previa y confirmación final.
- Seguimiento/derivación pendientes por defecto, nota única de seguimiento y especialidades existentes. Episodios quedan en un desplegable secundario; sus cambios pendientes bloquean la confirmación hasta guardarlos.
- Vista final desde el resultado firmado, fuentes utilizadas y PDF real. Las modificaciones administrativas no cambian el resultado firmado.

## Contratos, persistencia y despliegue

Aplicar en orden las tres migraciones posteriores a `20260925203524_patient_registration`:

1. `202609260001_consultation_workspace.sql`: RPC `consultation_start(operation, patient)`. La clave de operación identifica una sola consulta; un bloqueo transaccional serializa reintentos y comprueba médico/paciente. Auditoría y evento de uso se registran una vez.
2. `202609260002_consultation_care_plan.sql`: extensión opcional `medicalResult.carePlan`, recuperable mientras está pendiente y validada estrictamente al firmar. `ux04b_validate` guarda resultado, firma y proyecciones de seguimiento/derivación atómicamente. Trigger impide modificar después las proyecciones de un plan firmado. Resultados v1 y v2 anteriores sin la extensión conservan su lectura y firma originales.
3. `202609260003_analysis_attempts.sql`: coordinación de análisis por consulta/versión/contexto, con RLS y tokens. Solo contiene metadatos operativos, sin material clínico. Los fallos conocidos liberan el intento; una respuesta incierta requiere reconciliación, sin generar nuevamente a ciegas.

Otros cambios de contrato:

- Creación acepta `operationId` opcional, manteniendo los clientes anteriores.
- Al editar un resumen confirmado se exige `expectedSummaryAt`; un conflicto no sobrescribe contenido. Un resumen modificado invalida el contexto preparado anterior.
- Lectura de consulta expone versión del resumen y estado del intento para reconciliar. Respuestas privadas sin caché.
- La vista previa de contexto muestra exclusivamente contenido clínico preparado; no devuelve el prompt del modelo.
- `seguimiento` continúa siendo la única nota clínica de seguimiento. `carePlan` agrega decisión/fecha y derivación. No se crean tablas de notas, audio o transcripciones.

Las migraciones fueron aplicadas y registradas en Supabase local (puertos 55321/55322) y en Cloud el 28 de septiembre de 2026, junto con la edición guiada. En Cloud la recuperación parcial está activa y `clinical_result_activation` continúa desactivada. Esta última se habilita transitoriamente durante las pruebas locales y recupera su valor original. El contexto y el editor v2 requieren esa capacidad habilitada; la recuperación parcial depende de `ux04b_activation`. La UI conserva el camino compatible y explica la disponibilidad real. Ver el estado de activación en [GUIDED_REVIEW.md](GUIDED_REVIEW.md).

Audio, transcripción y notas siguen en memoria durante la sesión; se descartan al guardar el resumen. La protección de navegación no equivale a persistencia ni promete recuperar ese material tras cerrar la pestaña.

Un intento de análisis que queda en `processing` por caída del proceso después de llamar al proveedor no se libera por tiempo transcurrido: primero hay que comprobar su estado y reconciliarlo administrativamente. Esta restricción evita repetir una generación cuyo resultado todavía es incierto.

## Verificación final

- `npm run lint`: correcto, 0 errores y 10 advertencias preexistentes fuera de estos cambios.
- `npx tsc --noEmit`: correcto.
- `npm run build`: correcto, compilación de producción.
- Contratos de resultado v1/v2, continuidad, revisión parcial, audio, proveedor estructurado y formularios/PDF de pacientes: correctos.
- SQL real local: inicio idempotente y autorización; coordinación de generación; versiones; plan pendiente recuperable; firma atómica y proyecciones inmutables; compatibilidad histórica y rollback ante fallo de auditoría. Todas las pruebas transaccionales terminan en ROLLBACK.
- Navegador sobre producción: 11 grupos de comprobaciones A–H completados, 0 errores de JavaScript. Se probaron entradas existente/nueva/sin identificar, notas/síntesis directa, propuestas concurrentes, paginación/filtros/exclusiones, fallos y respuestas perdidas, nueve decisiones, diagnóstico, seguimiento/derivación, recuperación tras recarga, firma, PDF y modales de paciente.
- Chromium a 1440/1024/768/390/320 píxeles, modal de antecedentes ancho/altura acotados, foco contenido y devuelto con Escape.

[Resultados, capturas y comandos reproducibles](evidence/consultation-workspace/README.md).

Limitaciones verificadas: las respuestas de IA y transcripción fueron simuladas; el micrófono también fue sintético. No se verificaron servicios reales de OpenAI/OMS, dispositivos físicos, Safari/iOS ni lectores de pantalla. Sí se probaron el backend, la base local y el PDF reales. Los fallos HTTP se inyectaron deliberadamente y las respuestas de creación/guardado/firma se descartaron después de ejecutar la operación real para comprobar reconciliación.
