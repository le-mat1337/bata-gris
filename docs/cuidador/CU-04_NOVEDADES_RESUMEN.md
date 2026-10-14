# CU-04 — Novedades y resumen del período

Plan escrito antes del código el 14/10/2026. Repositorio revalidado con árbol limpio sobre el cierre CU-03; no se retrocede a commits históricos. Alcance inicial autorizado: implementación y aceptación local exclusivamente. La autorización posterior de migraciones Cloud, commit y push amplió ese límite únicamente para publicar CU-04; ver [publicación](evidence/cu-04/PUBLICACION.md). Sin cuentas reales, proveedores pagos ni mensajes. CU-05 a CU-09 continúan pendientes.

**Cierre:** implementado, aceptado localmente y publicado el 14/10/2026. Tres migraciones Cloud verificadas, commit `bbecb06`, Vercel READY y comprobación pública aprobada. [Publicación](evidence/cu-04/PUBLICACION.md); [próxima sesión CU-05](CU-05_CONTINUIDAD.md). [Evidencia, comandos y recorrido](evidence/cu-04/README.md), [contratos efectivos](evidence/cu-04/CONTRATOS.md), [correspondencia visual](evidence/cu-04/CORRESPONDENCIA.md).

## Recorridos y referencia

1. Seleccionar ficha/hospital en CU-01 → Novedades → categoría y relato → fecha conocida con precisión explícita → guardar → consultar desde otra cuenta → corregir/retirar con motivo → historia.
2. Preparar consulta → siete días, treinta días, mes anterior completo o fechas personalizadas → vista previa generada por servidor → seleccionar novedades/preguntas → revisar → guardar versión. Prepararla no comparte contenido con un médico.
3. Administración, desde la gestión existente de la ficha, habilita un médico activo del hospital → el círculo elige ese destinatario → revisa versión, fechas y destinatario → confirma «Compartir en BataGris» → el médico abre «Resúmenes del cuidado» desde la ficha.
4. Una corrección posterior se registra por separado → generar/revisar otra versión relacionada → compartirla sustituyendo explícitamente la publicación anterior si se desea. Retirar una nota no retira una publicación: se muestran las publicaciones afectadas y se permite retirarlas.

Se revisaron directamente HTML/CSS/JS (omitiendo binarios) de `el HTML de referencia de la CEO` y el PDF `/home/mat/Work/Bata_Gris_resumen.pdf`. `d-form`, `dNueva`, `dTag`, `dGuardar`, `dRenderLista` se corresponden con un diario compartido; `npGuardar/npRenderizar/npBorrar` se integran como categoría «Nota general», sin un segundo almacén. `dArmarMiResumen` se convierte en preparación guardada; `dArmarResumen/dMostrarModalEnvio/dCambiarMedico` en revisión y publicación interna confirmada. Se conservan DM Sans/Syne locales, paleta, etiquetas de categorías, tarjetas, formularios lavanda, modales y navegación CU-01. Se agregan precisión/autoría/historia/fechas reales. No se reproducen notas privadas, últimos siete registros, demos, contactos libres, WhatsApp ni falsa confirmación de envío. Original aislado y comparación 320/390/1440 quedan en evidencia propia.

## Novedades y fechas

Identidad/círculo/autor inicial inmutables, revisión creciente y snapshots inmutables. Categorías: síntoma o cambio relatado, conducta, dificultad, positivo, pregunta y nota general. Texto literal de 1–4.000 caracteres; ninguna inferencia de gravedad. Una pregunta conserva estado pendiente/resuelta declarado y autor de cada revisión. Resolver no convierte una respuesta familiar en respuesta médica. Cualquier miembro activo puede gestionar; no existe selector de autor.

Fecha del hecho distinta de creación y revisión técnicas: `instant` requiere instante con offset, fecha local y zona IANA coherentes; `day` conserva día y zona opcional sin inventar hora; `unknown` conserva fecha/instante/zona nulos. No se sustituyen por hoy. Fechas conocidas entre 1900 y 2199 y no futuras. Se admiten cargas tardías explícitamente identificadas. Vínculos opcionales a indicación+versión y a programación+key+fecha de ocasión, comprobados por DB en el mismo círculo con el motor CU-03; nunca cambian una declaración.

Listado paginado de 100, filtros por categoría/fechas, historial y retiradas. Fechas desconocidas se filtran por creación técnica y se identifican como tales. Corrección/retirada exige versión esperada; retirada conserva texto original y motivo. No hay borrado físico.

## Períodos y composición determinista

Fechas inclusivas: últimos siete/treinta días incluyen hoy en la zona de referencia; mes anterior es calendario completo. Personalizado hasta **93 días**, máximo de servidor. El servidor resuelve presets y devuelve fechas; no acepta reloj del cliente. Helpers privados permiten reloj fijo solo al operador de pruebas. Se recorre el rango en intervalos contiguos de hasta 31 días mediante `care_follow_occasions`, sin cambiar CU-03 ni conceder acceso a helpers. Se recorren todas las programaciones pertinentes, incluidas cerradas, sin el límite de la primera página pública de 100.

Cada programación usa sus días locales y zona de origen: el rango de fechas se aplica por calendario local a cada una. Las ocasiones se identifican por programación+key, nunca por conversión de un día sin hora a UTC. Estadísticas corresponden al día previsto, independientemente de fecha declarada o `recordedAt`. Condiciones no declaradas no existen en el denominador. Se suman cantidades: realizadas, no realizadas, sin registro, pendientes, canceladas y resultados conservados sobre canceladas; canceladas fuera del denominador. Cero: «Sin ocasiones». No se promedian porcentajes.

Incluye identidad mínima de ficha/hospital; período/zona de referencia y zonas originales; corte/generación; medicación registrada activa al corte separada de pautas del período; revisiones vigentes en el registro durante el período, versiones referenciadas por seguimiento y cargas retrospectivas con fechas declaradas que intersectan. La fecha técnica de carga no prueba vigencia clínica. Indicaciones sin organización se explicitan sin incumplimiento. Desconocidos permanecen desconocidos. Se conservan fuente, texto recibido, versiones, organización, cierres, ocasiones y declaraciones con historia incorporada; se excluyen respaldos y rutas de archivos. Las contradicciones entre fuentes se muestran sin resolverlas.

Novedades usan fecha del hecho; si desconocida, sección «Registradas en este período, fecha del hecho desconocida» según creación en zona de referencia. Preguntas pendientes anteriores pueden incluirse aparte. Seleccionar notas no altera seguimiento ni su denominador. Se muestran cantidad elegible/seleccionada/excluida sin revelar al médico IDs/textos excluidos.

Límites de volumen explícitos, con error íntegro: 500 indicaciones, 1.000 programaciones, 20.000 ocasiones, 500 novedades elegibles, 3.000 revisiones de indicación y 4 MiB por snapshot. No se retorna un resumen parcial si falla un intervalo o se excede un límite. El límite de volumen puede exigir menor rango; si las indicaciones actuales exceden el límite, se informa que requiere soporte.

## Versiones, selección y consistencia

Una función estable privada compone todo con un único snapshot PostgreSQL; el comando obtiene bloqueo de círculo compatible con CU-01/02/03. El corte técnico usa reloj del servidor. La vista previa inmutable persiste para reconciliar una respuesta perdida; puede guardarse durante 24 horas. El navegador solo entrega IDs seleccionados, nunca contenido/cifras arbitrarias. Guardar proyecta exactamente esa vista, incluso si se corrigieron o retiraron fuentes después; el corte permanece visible y se avisa que hay cambios posteriores. No incorpora información nueva silenciosamente. Una confirmación adicional y explícita publica exactamente la versión guardada revisada.

Versiones guardadas inmutables con numeración creciente por círculo, antecesora opcional del mismo círculo y período, fuentes/IDs/versiones, selección, cálculos y autor preparador. Las publicaciones guardan destinatario, autorización concreta, autor/fecha y sustitución opcional; retiradas en evento separado. Lecturas calculan aviso de cambios posteriores, sin entregar al médico fuentes nuevas. Recibos idempotentes y auditoría contienen solo IDs, acción, versión, huella y fechas, nunca texto de salud.

## Autorización médica

Administración habilita y revoca destinatarios en `/admin/cuidado`, tras guard administrativo vigente. La excepción service role solo ejecuta RPC de identidad/autorizaciones, nunca composición ni lectura de contenido. Cuenta Auth habilitada, médico/profesional y hospital activos, mismo hospital de ficha. Los permisos médicos vigentes sobre ficha se comprueban además de `clinicalSession()`. No membresía implícita ni directorio público; el portal recibe solo nombre e ID opaco de autorización.

Lectura médica exige sesión ordinaria + acceso vigente a ficha + autorización específica no revocada + publicación dirigida y no retirada. Todas las tablas nuevas con RLS y sin acceso directo ordinario; proyección cerrada por RPC. No se amplían policies CU-01/02/03. Trazabilidad limitada a las fuentes incluidas; sin acceso indirecto a diario completo, miembros o respaldos.

Revocar autorización retira publicaciones asociadas en la misma transacción; reautorizar crea identidad nueva y no resucita ninguna publicación. Retirar publicación por un miembro no modifica autorización general. Baja del miembro publicador conserva historia y publicaciones: el permiso es el acto explícito del círculo y la autorización administrativa, no la sesión del autor. Cualquier miembro activo puede retirarlas. Se explica que ninguna retirada recupera copias descargadas.

## Rutas, exportación y errores

Contratos estrictos `lib/care/news.ts` y `lib/care/summaries.ts`, independientes de voice.v1 y espejados en JSON Schema DB. RPC acotadas de diario, generación/guardado/publicación/recibo, lectura médica y administración. Rutas bajo `/api/care/circles/[circleId]/news|summaries`, `/api/patients/[id]/care-summaries` y `/api/admin/care/patients/[patientId]/recipients`.

Pantalla/texto/PDF derivan de una misma representación canónica, con rótulo «Información aportada por pacientes/cuidadores. No es un documento clínico confirmado». Exportar solo versión revisada guardada o publicación autorizada, con revalidación en cada petición y otra inmediatamente antes de entregar PDF. Sin URL pública, Storage público, token anónimo, sellos clínicos ni prompts de IA. Copiar solo confirma tras Clipboard exitoso; ante fallo, texto seleccionable. Sin indicadores de leído/revisado/atendido.

Idempotencia actor+operación+hash, bloqueo de círculo y versión esperada. Reintento idéntico devuelve recibo original; distinto cuerpo/versión: 409. Revocación/publicación comparten bloqueo. 400 inválido, 401 sesión, 404 indistinguible, 409 conflicto, 413 volumen, 503 resultado incierto. UI conserva comando para comprobar/reintentar; nunca crea otro ID silenciosamente. Respuestas privadas no-store, origen, cuerpo <=64 KiB, mensajes sin contenido sensible. Fallos no se convierten en listas vacías.

Portal conserva formularios/foco en sondeo exitoso de 15 s; incertidumbre oculta/bloquea, cambios de paciente/cuenta/logout descartan, respuestas tardías ignoradas. Vista médica aplica el mismo ciclo, incluyendo pestaña oculta/foco/atrás/adelante. Sin almacenamiento de salud en navegador ni guardado al cerrar.

## Verificación y activación

Contratos/generadores, SQL con rollback y reloj controlado privado, navegador Chromium con Supabase Auth/Postgres local real. Cubrir historias, precisión, tardíos, enlaces ajenos, texto inerte, respuesta perdida/conflictos; períodos 28/29/30/31/93 días y >100 programaciones, cierres/DST/múltiples zonas, retiradas/condiciones/cero, snapshot estable y selección; permisos por roles/círculos/hospitales/cuentas, JWT revocado, nueva autorización; copia fallida y PDF descargado coherente; foco/teclado/modales/sondeo/respuestas tardías a 320/390/1440. Diferenciar fallos inyectados, emulación y axe de proveedor caído/dispositivo/lector reales.

Ejecutar lint/build local sin claves pagas; regresiones CU-01/02/03, contratos/SQL voice.v1, hospitales y agenda en carpetas CU-04 nuevas. No sobrescribir evidencia histórica. El plan inicial aplicó migraciones aditivas solo a Supabase local habitual, sin reset. Después se recibió autorización separada y se aplicaron las tres migraciones Cloud antes de publicar el frontend; ver la evidencia de publicación. El cierre y límites comprobados se registran abajo y en la evidencia; la aceptación incluye los cuatro recorridos completos.

## Implementación efectiva y cierre local

Se agregaron `lib/care/news.ts`, `summaries.ts`, `summary-presentation.ts`, `summary-server.ts`, el renderer `lib/reports/care-summary-pdf.tsx`, paneles compartidos de novedades/resumen, administración de destinatarios y lectura médica. Integración en portal actual, `/admin/cuidado` y enlace real desde `/patients/[id]` hacia `/patients/[id]/care-summaries`. Las rutas y nueve tablas/RPC/grants se detallan en [CONTRATOS.md](evidence/cu-04/CONTRATOS.md).

Tres migraciones nuevas, aplicadas localmente y después en Cloud con autorización expresa: `202610140005_care_summaries.sql`, `202610140006_care_summary_contracts.sql` y `202610140007_care_summary_provenance.sql`. Esta última limita `hasChanges/affected` médicos a las novedades, indicaciones y ocasiones incorporadas y agrega fechas inclusivas a la lista médica. No revela cambios de notas excluidas. Archivos publicados CU-01/CU-02/CU-03 intactos. [Huellas y entorno](evidence/cu-04/migrations.json).

| Condición de cierre | Evidencia obtenida |
|---|---|
| Novedades persistentes, aisladas y corregibles | SQL + dos cuentas ficticias en Auth local real; autor inicial, revisiones, retiro/historia desde UI y respuesta perdida tras commit. |
| Resumen completo por paciente/fechas | 103 programaciones, 93 días, 9.486 ocasiones sin duplicar/truncar; meses calendario, siete días frente a doce entradas y límites que abortan. |
| Consumo correcto CU-02/CU-03 | Fuente/versiones antiguas, cierres, horarios/momentos, DST, datos tardíos, condiciones y retiradas; sin otro motor de recurrencia. |
| Revisión/publicación exacta | Selección de IDs y snapshot inmutable del servidor; modal sin publicación implícita, nueva versión relacionada/sustitución, cambios posteriores sin reescritura. |
| Lectura médica y revocación | Ficha real, destinatario concreto, otras cuentas/hospitales denegados, JWT idéntico revocado, carrera publicar/revocar, baja del publicador y otro paciente conservado. |
| Exportación coherente | Cada línea canónica presente en PDF descargado; texto/pantalla coincidentes; Clipboard fallido y nativo; PDF en curso denegado después de revocar. |
| Ausencia de filtraciones | API/RPC/tablas/helpers, IDs adulterados, fuentes excluidas, admin sin contenido, permiso incierto, cambio de contexto/logout y respuesta tardía. |
| Fidelidad y accesibilidad | Original aislado, correspondencia/galería 320/390/1440; cero infracciones axe/desbordamiento en 12 estados; teclado, foco, Escape y sondeo conservando revisión. |

[Pruebas ejecutadas y límites](evidence/cu-04/README.md): contratos/generados, SQL con rollback/reloj privado, siete grupos de navegador, cinco complementarios y concurrencia real; lint con cero errores/diez advertencias previas y build/TypeScript; regresiones CU-01/CU-02/CU-03, voice.v1, hospitales y agenda aprobadas. La evidencia distingue servidor/DB/PDF reales de errores de red/Clipboard y fixture inválida inyectados. No se afirma prueba con lector real ni dispositivo físico.

La aplicación local se deja en `http://127.0.0.1:3125`, con credenciales ficticias privadas en `/tmp/cu04-fixtures.json`. La publicación remota posterior quedó verificada por separado. Dispositivos/lectores reales y CU-05 a CU-09 no forman parte de la aceptación local. Permanecen los límites de 93 días/volumen, vista previa de 24 horas, imposibilidad de recuperar copias descargadas y reglas temporales CU-03. CU-05 a CU-09 y la purga global CU-02 continúan pendientes. No hubo IA, correo, WhatsApp, push, chat ni cambios de agenda/consultas.
