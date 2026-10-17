# CU-07 — Entrega desde consultas médicas confirmadas

Plan previo a la implementación, 17/10/2026. Base revalidada: `main`, `6809fdb02e4293d7cfa6fbf83fc41d3dd20f7d07`, árbol limpio, sin AGENTS.md aplicable. Se contrastaron los planes efectivos CU-01–06, sus cierres y el flujo vigente `voice.v1`. Autorización inicial: código, migraciones aditivas y pruebas **locales**, sin Cloud ni despliegue. El pedido posterior autorizó commit, migraciones y push/publicación: [registro de publicación](evidence/cu-07/PUBLICACION.md). Permanecen excluidos reset, cuentas reales de prueba, comunicaciones y APIs pagas.

## Alcance y decisiones centrales

Entrega opcional del profesional autor desde una revisión confirmada, selección explícita, publicación persistida, recepción por el círculo autorizado, incorporación compartida, organización CU-03 y retorno CU-04. No se modifica la confirmación clínica ni se condiciona el PDF a tener círculo. CU-08, CU-09, mensajería, reservas, interpretación clínica, nuevos proveedores y aceptación externa CU-05/CU-06 quedan fuera.

La unidad seleccionable mínima es **un campo completo**: `doctorTreatment`, `recommendations`, `alarms` o `followUp`. Cada uno admite los 12.000 caracteres de voice.v1. No se recorta, divide, resume ni modifica el original al compartir. Para modificarlo, el autor corrige y confirma una nueva revisión clínica. Selección vacía no publica. `medicationOptions`, referencias, audio, transcripciones, antecedentes, hallazgos, diagnósticos, triage y documento/PDF completos no integran esta proyección.

Solo se puede iniciar una publicación de la **última revisión confirmada y actualmente cerrada** (`voice_sessions.final` presente y revisión coincidente). Una corrección abierta bloquea nuevas publicaciones de esa consulta; conserva las entregas anteriores. La revisión y la versión de sesión vistas al preparar se envían como precondiciones; una confirmación/corrección concurrente produce conflicto, nunca sustituye la fuente elegida. El servidor obtiene `voice_revisions.snapshot`, no acepta texto fuente del navegador. Una entrega por consulta/revisión; selección posterior distinta requiere nueva revisión confirmada. Esta limitación reduce ambigüedad y duplicación, y se explica antes de publicar.

## Identidad y permisos

Consulta → `consultations.patient_id/hospital_id/doctor_id` → ficha/hospital → círculo único por ficha. Se comprueba también `voice_sessions.doctor_id`. Los nombres del snapshot son etiquetas históricas, nunca mecanismos de vinculación. El publicador se obtiene de Auth y debe coincidir con el autor persistido. No se vincula por nombre, documento, correo ni medicamento.

| Actor | Facultades CU-07 |
|---|---|
| Autor médico habilitado, hospital activo, consulta propia coherente | Preparar, publicar, consultar sus entregas y retirarlas. No recibe acceso al círculo ni al diario. |
| Otro médico que puede leer historia hospitalaria | No publica ni retira en nombre del autor. Conserva lectura clínica vigente fuera de CU-07. |
| Paciente/cuidador con cuenta y membresía vigentes | Leer entregas dirigidas a su círculo, incorporar, anotar y organizar; gestionar estado familiar e historia. |
| Administración | Habilitar/revocar vínculos existentes CU-01 y destinatarios CU-04; sin contenido nuevo. |
| Secretaría/anónimo/miembro revocado | Sin acceso al contenido CU-07. |

Destino habilitado: círculo de la ficha con al menos una membresía vigente de una cuenta de cuidado habilitada. Un cuidador autorizado basta; no se requiere cuenta adicional del paciente. No se crean cuentas, círculos ni membresías desde la entrega. Falta de destino muestra el paso administrativo. CU-04 es autorización en dirección opuesta y permanece independiente.

Toda lectura/escritura revalida sesión, cuenta, rol/membresía y hospital en RPC; UI no constituye permiso. Tablas nuevas privadas con RLS, sin grants directos para roles de aplicación. Funciones internas sin EXECUTE público, `search_path=''`. Rutas con origen/cuerpo acotados y respuestas privadas no-store. Misma sesión/JWT deja de autorizar tras revocación.

## Estados, recorrido y fechas

Médico: confirmar con voice.v1 → acción opcional «Entregar al cuidado» → paciente/hospital/destino/revisión → selección → vista previa literal → confirmar publicación → referencia persistida → consultar/retirar. Preparación vive solo en memoria; cerrar no guarda. Publicación acredita persistencia, nunca lectura humana.

Cuidado: Inicio/«Resumen del médico» → entrega pendiente → profesional y revisión exacta → revisar campos → seleccionar → incorporar explícitamente → Indicaciones → organizar con CU-03 → declarar resultados/novedades → preparar/guardar/publicar resumen CU-04 para destinatario autorizado.

Fechas separadas: registro del encuentro (`consultations.created_at`, rotulado como tal, no fecha clínica inventada), confirmación (`voice_revisions.created_at`), publicación, incorporación, revisión familiar e inicio explícito de organización. Fecha de indicación no expresada: null. No sustituir por hoy.

Estados por elemento: disponible/pendiente; incorporado; reemplazado explícitamente; retirado. Una entrega puede tener estados mixtos. Ninguna apertura acredita lectura ni genera telemetría de lectura. Incorporar no activa organizaciones, avisos, declaraciones, novedades, resúmenes ni agenda.

## Persistencia y contratos

Nuevo contrato `care-delivery.v1`: comandos separados médico/círculo, IDs de operación y recibos. Tablas de publicaciones, elementos, incorporaciones, invalidaciones y operaciones. Publicación inmutable guarda IDs persistidos, revisión exacta, versión de sesión, autor/nombre histórico, fechas y selección. Elementos guardan únicamente campo y texto seleccionado; restricción única consulta/revisión y campo por publicación. Invalidación es evento inmutable, no borrado. Una incorporación por elemento en todo el círculo, FK a indicación; autor/fecha/membresía capturados de servidor.

CU-02 extiende aditivamente `origin` con `professional_delivery`. No se reclasifica ninguna fila anterior. Se incorpora como indicación general con texto literal hasta 12.000 caracteres, sin estructuración de medicamento ni fechas inferidas. Los comandos familiares conservan sus límites anteriores. Los lectores de revisiones admiten una extensión opcional de procedencia profesional y nota familiar separada; los snapshots existentes siguen intactos y legibles.

La procedencia del snapshot incluye publicación/elemento, consulta/revisión, paciente/hospital/círculo, profesional, confirmación/publicación e incorporación. El texto profesional es el `receivedText` protegido. Notas familiares tienen texto y autor/fecha propios. Cambios de estado son declaraciones familiares, no decisiones médicas. No se permite «Corregir» el original ni por RPC antigua ni por wrapper CU-05; el control vive además en un trigger de revisiones. Anotar no cambia pauta ni cierra organizaciones. Suspender/archivar conserva historia y efecto CU-03; reanudar una fuente invalidada no la vuelve utilizable.

## Idempotencia, sucesión y recuperación

| Caso | Comportamiento resuelto |
|---|---|
| Misma operación tras respuesta perdida | Recibo original tras reautorizar; mismo UUID/cuerpo. Operación reutilizada con otro cuerpo: conflicto. |
| Dos pestañas, misma revisión y selección | Una publicación lógica; ambas recuperan su referencia. Selección diferente: conflicto y revisión explícita. |
| Dos integrantes incorporan el mismo elemento | Una indicación compartida; respuesta identifica incorporación existente y su autor. |
| Indicación familiar que parece coincidir | Permanece intacta; no fusión, conversión ni reemplazo por similitud. |
| Borrador/corrección abierta | No publicable; entregas anteriores permanecen hasta acción explícita. |
| Nueva confirmación no publicada | No modifica contenido ni automatizaciones anteriores. |
| Revisión sucesora publicada | Cada campo seleccionado declara el ID exacto del elemento anterior del mismo campo que reemplaza, o null si es nuevo. Se verifica contra el vigente. |
| Selección parcial | Campos omitidos de publicaciones anteriores siguen vigentes. La UI enumera lo que agrega, reemplaza y conserva antes de confirmar. |
| Retirada antes de incorporar | Impide incorporación; listado histórico muestra estado, sin texto retirado no incorporado. |
| Retirada/reemplazo después de incorporar | Original e historia conservados; fuente no elegible para nueva organización, automatización detenida. No equivale a suspender clínicamente un tratamiento. |
| Nueva membresía autorizada | Ve entregas disponibles y la historia compartida ya incorporada; nunca reactiva retiradas ni preferencias revocadas. |
| Baja del profesional/cuenta | Impide nuevas publicaciones/retiradas y lectura médica; conserva autoría y entregas ya publicadas. Una baja de acceso no es retractación clínica. |
| Hospital deshabilitado | Bloquea lectura/escritura y avisos del ámbito por reglas vigentes; no borra historia. Rehabilitación no revive preferencias CU-06 revocadas. |

La retirada es de contenido compartido; la sustitución identifica una nueva fuente seleccionada. Ambas invalidan el elemento para incorporaciones/organizaciones nuevas. El autor puede retirar toda una publicación; los eventos individuales permiten respetar elementos ya sustituidos. No se permite reactivar un elemento invalidado. Una nueva revisión debe publicarse/incorporarse/reorganizarse explícitamente.

## CU-03 y CU-06: cierre efectivo y bloqueos

Se reutilizan `care_generate` y `care_follow_occasions`; no hay segundo motor. Cada organización conserva indicación y revisión exacta. Alarmas solo admiten organización condicional; seguimiento textual admite puntual o condicional, sin reserva institucional. Para otros campos la familia revisa modalidad/fechas/zona y declara esa organización como propia, sin validación médica de su estructuración.

Invalidaciones registran instante de servidor. Cierre efectivo es el más temprano entre cierre CU-03 y evento de fuente, incluso cuando ya había un cierre futuro inmutable. No se reescribe ese cierre histórico. Horas posteriores se cancelan; días sin hora conservan la semántica CU-03 (cierre durante el día conserva ese día). Resultados anteriores y sus correcciones permanecen. Una fuente invalidada detiene autorización de avisos inmediatamente, incluidos reservados y momentos sin hora del día, aunque las ocasiones históricas conserven su significado.

Publicación médica bloquea sesión voice → círculo → hospital → cuenta/perfil profesional → entidades de entrega/indicaciones. Confirmación voice no toma círculo; cuidado no toma sesión voice. Incorporación/organización/retiro se serializan en círculo. Invalidez se consulta en autorización final CU-06 bajo ese mismo bloqueo. No se toman configuración ni trabajos al retirar; reconciliación CU-06 conserva orden configuración → trabajos. Un intento autorizado antes de retirar puede estar en tránsito y no se puede deshacer. No activar despacho real.

## CU-04 y compatibilidad

Los nuevos resúmenes usan `care-summary.v2`, con procedencia capturada en revisiones y estados de fuentes al corte. `care-summary.v1` sigue leyéndose sin reinterpretar documentos anteriores. Pantalla/texto/PDF usan una representación común del snapshot. El encabezado distingue fuentes profesionales y aportes familiares; el documento completo sigue siendo un resumen del círculo, no consulta clínica confirmada. Cambios posteriores no reescriben documentos guardados/publicados.

El retorno mantiene la autorización específica, selección, guardado y publicación dirigida CU-04. El autor de la entrega no gana acceso a resultados ni al diario. No se agrega nada del círculo a prompts voice.v1.

## Correspondencia visual y accesibilidad

Referencia original disponible en `el HTML de referencia de la CEO`; copia de lectura sin binarios en `/tmp/cu07-cuidador-readable.html`, PDF leído mediante extracción local. Se revisaron `renderResumenMedico`, última consulta, `mailIndicacionesRenderRevision`, `renderIndicaciones`, `renderHabitos`, selección/navegación y redefiniciones finales. «Mail del médico» no se usa como sello verificable. Se conserva tarjeta rosa de resumen, campos lavanda, selección revisable, acordeones, DM Sans/Syne locales, controles grandes y navegación actual. No copiar checklist automático, fecha por defecto ni cruces por texto del prototipo.

Médico conserva patrones del workspace, con revisión y confirmación opcionales. Ambos recorridos muestran vacío, sin destino, conflicto, retirado, incorporado, permiso incierto, error recuperable y recibo confirmado. Sondeo de 15 s conserva selección/foco; incertidumbre oculta/bloquea. Cambio de contexto cancela respuestas y borradores. Lectura explícita CU-05 segmentada/cancelable, sin fallback remoto ni autoplay. Comparar 320/390/1440 y recorrer original aislado con toda red externa y APIs nativas bloqueadas.

## Secuencia, pruebas y operación

1. Capturas aisladas y contraste de contratos/SQL efectivos.
2. Contratos y migraciones nuevas para entrega, protección y cancelación; aplicar solo a 55322 sin reset, registrar hashes.
3. API de sesión ordinaria, recepción e integración médica/cuidado, resumen v2 compatible.
4. Auth/Postgres reales, nuevas cuentas ficticias, confirmación manual real voice.v1 y recorrido completo hasta lectura médica del resumen.
5. Probar selección mínima en DB/red; textos 12.000; fuente borrador/antigua/concurrente; permisos/IDs/origen falsificados, tablas/RPC/roles, revocación con mismo JWT y cuenta/hospital deshabilitados; concurrencia y recibos; comandos CU-02/CU-05; retirada antes/después y cierre futuro; aviso reservado frente a invalidación.
6. Lint, build/TypeScript, generadores/contratos y SQL/regresiones CU-01–06, voice.v1, hospitales/agenda según rutas compartidas. Inspeccionar suites y aislar toda evidencia nueva en `evidence/cu-07/`.
7. Evidencia de correspondencia, capturas, contratos, permisos, operación, recuperación y límites; actualizar ESTADO y preparar CU-08 sin implementarlo.

Runner `scripts/serve-care-local.mjs`, app 3125, API 55321/DB 55322 revalidados. Proveedores normales apagados. Dobles locales de push/asistencia solo donde la prueba lo exige y señalizados. La prueba local no acredita entrega física, foto real ni voz nativa. Al cerrar queda app normal y despacho deshabilitado. La publicación/migración Cloud se realizó después con autorización expresa, según [PUBLICACION](evidence/cu-07/PUBLICACION.md).

## Resultado

Implementado y probado **localmente**. Siete migraciones nuevas `202610170001`–`202610170007`, aplicadas aditivamente a 55322 y verificadas por hash; ninguna migración previa fue editada. Contratos, RPC, API, acción médica, recepción/incorporación y notas familiares funcionan en la aplicación existente. Las nuevas preferencias/vistas previas CU-06 también rechazan fuentes invalidadas; las operaciones ya confirmadas siguen recuperables.

Once grupos de motor con Auth/Postgres reales y cinco de carreras aprobados. Circuito manual real `voice.v1` hasta retorno CU-04, texto extenso completo, origen protegido, publicaciones concurrentes, incorporaciones compartidas, retiros/reemplazos, cierres futuros, revocaciones con el mismo JWT, rol doble, cuenta/hospital deshabilitados, v1 preexistente y v2 sin reescritura. Los jobs push de prueba son sintéticos y no se envían; se ejercita la autorización real con configuración solo visible dentro de una transacción revertida.

Build/TypeScript aprobado y lint sin errores (10 advertencias preexistentes). 23 grupos de contratos/generadores/SQL/voice/hospitales y siete suites de regresión de navegador/agenda aprobados. Prototipo aislado y comparación de ambos recorridos a 320/390/1440. Cinco grupos de aceptación navegada aprobados, 13 controles visuales/axe sin infracciones detectadas y 55 controles anónimos locales. [Evidencia y resultados definitivos](evidence/cu-07/README.md), [contratos](evidence/cu-07/CONTRATOS.md), [correspondencia](evidence/cu-07/CORRESPONDENCIA.md), [operación y recorrido local](evidence/cu-07/OPERACION.md).

Publicado por autorización posterior: lectores compatibles v1/v2 antes de la migración, siete migraciones Cloud verificadas, código completo `0f54469` en origin/main y Vercel READY. Se conservaron huellas de 95 tablas anteriores; 62 controles anónimos locales y 62 de producción aprobados, incluidas las rutas médicas nuevas protegidas por no-store en el proxy. [Publicación, commits y verificación Cloud](evidence/cu-07/PUBLICACION.md). Aplicación local en 3125 y producción con proveedores/dispatch deshabilitados. Continúan pendientes externos de CU-05 y recepción física CU-06; no se consumieron llamadas pagas. [CU-08_CONTINUIDAD.md](CU-08_CONTINUIDAD.md) incluye el pedido para iniciar la próxima etapa, sin implementar responsabilidades ni CU-09.
