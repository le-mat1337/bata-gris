# CU-02 — Indicaciones y tratamiento mediante carga manual revisada

Plan del 14/10/2026, escrito antes de implementar y actualizado con el resultado. Base contrastada: `d8d45c6`, árbol inicialmente limpio; CU-01 permanece instalado. **CU-02 implementado, verificado y publicado**, con persistencia real, permisos, mantenimiento y adjuntos. Primero se completó la aceptación local; después el usuario autorizó expresamente migraciones Cloud, commit y push. [Resultados y repetición](evidence/cu-02/README.md), [correspondencia](evidence/cu-02/CORRESPONDENCIA.md), [comparación visual](evidence/cu-02/comparacion.html) y [publicación](evidence/cu-02/PUBLICACION.md).

Las dos migraciones están aplicadas y verificadas en Frankfurt; [evidencia remota](evidence/cu-02/cloud-migration.json). El commit de aplicación `2ba1656` fue subido a `origin/main`, desplegado por Vercel y comprobado públicamente. No se usaron cuentas reales ni fixtures remotas. CU-03 sigue fuera de alcance.

## Recorrido y referencia

Entrar por CU-01 → elegir explícitamente paciente → abrir Medicación o Indicaciones generales → transcribir/pegar → revisar paciente, pauta, fuente y faltantes → confirmar → consultar detalle e historia → corregir o declarar suspensión/reanudación/archivo con otra revisión.

Se inspeccionaron directamente HTML, CSS y JavaScript de `el HTML de referencia de la CEO` (sin binarios) y el PDF `/home/mat/Work/Bata_Gris_resumen.pdf`. Referencias: `acc-medicacion`, `form-medicamento`, `med-lista`, `acc-indicaciones`, `form-indicacion`, `indicaciones-lista`; funciones `guardarIndicacion`, `renderIndicaciones`, `medCargar`, `medGuardar`, `medFrecSel`, `medCalcFin`, `medCalcDias`, `medSuspender`, `medBorrar`, `fiArchivoElegido` y versión final de `famSetActivoSinNavegar`.

Se extiende el portal de CU-01: DM Sans/Syne locales, tarjetas de 14 px/radio 12 px, formulario lavanda, campos de radio 8 px, acordeones y selección de persona. Medicación conserva acceso «+ agregar», frecuencia rápida y personalizada, momento y duración. Indicaciones conserva texto, profesional, fecha y respaldo. Se agrega revisión inline, detalle/historia, autoría y estados. El profesional es texto declarado, sin selector de directorio. Una única nota compartida reemplaza las dos atribuciones ficticias del original. Archivo sustituye borrado físico; suspensión requiere declaración revisada. No se reproduce la frecuencia acumulada ni fecha «hoy» por defecto.

Comparación obligatoria a 320/390/1440 en navegador aislado, servicios externos bloqueados, fixtures. Evidencia nueva en `docs/cuidador/evidence/cu-02/`; nunca sobrescribir CU-01.

## Alcance y significado

Una carga pertenece a un círculo existente e inmutable. Todas tienen origen `manual_family`: fuente declarada y transcripción separadas de su estructuración manual. Revisión familiar significa fidelidad de la carga, no validación médica ni suficiencia para programar. No se infieren posologías, horarios, fechas ni vinculación clínica.

Se excluyen CU-03 a CU-09, IA/OCR/voz, ocasiones, check-ins, adherencia, recordatorios, mensajes, turnos, publicación clínica, diario, directorio, responsables y bienestar. Sus controles del HTML no se muestran como disponibles. Pegar texto conserva un único texto; no extrae instrucciones.

## Modelo y estados

`care_instructions` mantiene ID, círculo, tipo, estado y versión actual. `care_instruction_revisions` conserva snapshots inmutables con contenido, cuenta/nombre del revisor, fecha técnica, acción y motivo declarado. La primera revisión conserva la fuente inicial; las posteriores nunca la sobrescriben. La creación y cada actualización son revisiones explícitas. `care_instruction_operations` guarda recibos mínimos (actor, operación, hash, registro, versión), sin contenido. La auditoría técnica registra solo IDs, acción, versión y fecha.

Contenido estricto:

| Campo | Regla |
|---|---|
| Tipo | `medication` o `general`, inmutable. |
| Texto recibido | Literal, hasta 8.000 caracteres; requerido en general; puede faltar en medicación si solo se conoce el nombre. No se recorta el texto pegado. |
| Fuente | Texto declarado opcional hasta 500; null significa desconocida. |
| Fecha de indicación | Fecha de calendario nullable, distinta de fecha de carga. |
| Profesional | Texto declarado opcional hasta 200, sin ID de cuenta. |
| Medicación | Nombre requerido hasta 200; cantidad/dosis y unidad opcionales; frecuencia cerrada (una/dos/tres veces por día, cada 8/12 h, personalizada o desconocida); texto personalizado hasta 500. Nunca convertir dos veces/día en cada 12 h. |
| Momento/condiciones | Texto manual opcional hasta 500, con opciones rápidas del HTML. Sin horas inferidas. |
| Duración | Inicio y fin de calendario, días enteros 1–36.500, base `days`/`end`/null. Se conserva la selección original y los valores estructurados. Inicio + N días cuenta el inicio como día 1: fin = inicio + N − 1. Solo calcular si ambos datos se conocen; controlar consistencia en cliente, servidor y SQL. Elegir fin sin inicio no inventa inicio ni días. |
| Nota | Opcional hasta 2.000, compartida. Autor/fecha salen de DB; una corrección de la nota identifica al nuevo autor conservando la anterior en historia. |
| Respaldo | Un archivo opcional por versión, también para medicación; quitar/reemplazar conserva el anterior en su revisión. |

Estados: `active` al crear; `active → suspended → active`; `active/suspended → archived`. Archivo es terminal en este segmento, visible en «Archivados» y su historia; no borra antecedentes. Corrección conserva estado, y no cambia tipo/círculo. Suspensión/reanudación/archivo requieren motivo declarado y revisión explícita. No son recomendaciones para cambiar tratamientos. No hay estado «completo» que implique programabilidad.

## Autorización

Paciente titular y cuidador activos leen/gestionan todas las cargas compartidas del círculo. Ningún rol de personal/admin concede acceso adicional. Cuenta profesional con membresía actúa como integrante. Cada lectura, descarga, reserva y escritura verifica cuenta Auth habilitada, perfil de cuidado, membresía vigente y hospital activo. Sesión ordinaria, RLS y RPC cerradas con `search_path=''`; sin service role en las rutas del módulo. Sin nuevas políticas sobre pacientes completos, consultas, voz o PDF médicos.

El círculo referencia paciente/hospital de CU-01; no se aceptan propietarios, autor, revisor, fechas técnicas, consulta ni procedencia profesional desde el cliente. Solo SELECT autorizado en tablas de contenido; mutaciones mediante RPC acotadas. Revocación impide nuevas peticiones incluso con el mismo JWT. Bloqueos de círculo y hospital coordinan escrituras con revocación y desactivación.

## Contratos, rutas y errores

Contratos Zod separados de `voice.v1`, con espejo JSON Schema en SQL y validaciones semánticas de fechas/transiciones. API bajo `/api/care/circles/[circleId]/instructions`: GET lista, POST comando; detalle `…/[instructionId]` devuelve revisiones; `…/operations/[operationId]` reconcilia resultado; `…/attachments/[attachmentId]` sube/descarga respaldo con registro destino explícito. Identificadores opacos, respuestas `private, no-store`, errores genéricos sin contenido clínico.

Comando: ID de operación, ID de registro estable, versión esperada (0 al crear), acción, revisión explícita verdadera, contenido o motivo y referencia de archivo. Doble envío con mismo actor/operación/cuerpo devuelve el recibo original. Reutilización con otro cuerpo: 409. La versión esperada evita pisar cambios. Concurrencia se comprueba bajo bloqueo; no basta la UI.

400 inválido; 401 sesión ausente; 404 indistinguible para ajeno/inexistente/revocado/inactivo; 409 conflicto; 413 archivo grande; 415 archivo inválido; 503 resultado no comprobable. Una respuesta perdida conserva comando y archivo en memoria, bloquea edición y ofrece comprobar/reintentar el mismo comando. Si hay conflicto, conserva borrador local, muestra versión guardada y exige elegir cargarla o volver a revisar el propio borrador contra esa versión. Nunca muestra guardado antes de confirmación.

## Adjuntos y fallos parciales

Bucket privado `care-instruction-files`; JPEG, PNG o PDF, máximo 3 MiB (3 × 1.024² bytes, como el HTML). Validación de bytes, firma, MIME y decodificación de imagen/parseo PDF en servidor; límites de dimensiones/páginas. Sin SVG/HTML, archivos vacíos, imágenes truncadas ni PDF cifrado/activo. Validar formato no equivale a antivirus ni OCR. Descarga como archivo, con `nosniff`, sin URL pública/firmada ni preview HTML.

La reserva tiene círculo, registro previsto, autor, hash, tamaño, MIME, ID/path opacos y vencimiento de 24 h. Se sube solo tras confirmar revisión, antes del commit del registro. La operación final comprueba que el objeto existe y pertenece al mismo registro/círculo. Objeto inmutable: no se permite upsert/reemplazo físico de uno referenciado. Reintentar reserva/subida conserva ID y hash. Fallo previo al commit deja pendiente, no una indicación guardada sin respaldo. Los respaldos reemplazados se conservan porque integran historia.

Reservas vencidas dejan de admitir lectura/subida/commit. Limpieza oportunista acotada de pendientes vencidos con sesión autorizada del mismo círculo al leer/subir; eliminación mediante API Storage, reintento en visitas posteriores. Si el círculo no vuelve a tener miembros activos, el objeto inaccesible puede permanecer físicamente: no se habilita servicio privilegiado ni se promete purga global. Las reservas se mantienen como tombstones para evitar reutilización. No se borra metadata de Storage directamente con SQL.

## Continuidad del portal

El sondeo exitoso del mismo usuario/círculo actualiza permiso sin desmontar editor, cerrar acordeón ni cambiar foco. Separar estado de verificación de estado de edición. Ocultar y bloquear la sección mientras no se puede comprobar autorización, conservar borrador solo en memoria del mismo contexto; cuenta distinta/revocación/logout/cambio de paciente descartan todo. En volver a foco/atrás/adelante se oculta hasta revalidar. Ignorar respuestas tardías tras cambio de contexto, cancelar lecturas y no enviar escrituras nuevas hasta recuperar permiso. Sin autosave de cierre ni cola offline, localStorage, sessionStorage o IndexedDB de salud.

## Secuencia y aceptación

1. Plan y capturas aisladas del original; contratos, migración aditiva y pruebas SQL.
2. Rutas con sesión, Storage privado, validación de archivos e idempotencia.
3. Portal y editor/revisión/detalle/historia, preservación de borrador ante sondeo y conflicto.
4. Supabase local real: titular/cuidador, dos miembros/sesiones, homónimos/dos hospitales/múltiples vínculos; RLS de contenido/revisiones/adjuntos, personal/ajenos, JWT revocado y hospital inactivo.
5. Navegador: recorrido completo, fechas desconocidas/pauta incompleta, frecuencia sustituible, doble envío/respuesta perdida/conflicto, sondeo de 15 s, red, paciente/logout/historial, archivos válidos/invalidación/límites/fallos parciales, texto inerte.
6. Comparar 320/390/1440, teclado/foco/desbordamiento y axe. Documentar que emulación/axe no es lector real.
7. Lint/build con `serve-care-local.mjs` (claves pagas vacías), contratos, SQL, CU-01, voice.v1, hospitales y agenda. Scripts nuevos rechazan destinos remotos por defecto. Fixtures `@example.invalid`, ningún reset ni API paga.
8. Actualizar plan/ESTADO/índices, registrar migraciones y pruebas reales, publicar galería y límites locales. CU-03 y posteriores permanecen pendientes.

Activación ejecutada por autorización posterior: se instalaron ambas migraciones CU-02 (esquema y contrato generado) antes de publicar la aplicación. Se comprobaron permisos y bucket privado en Cloud y las rutas públicas del despliegue. Retirar UI no revoca membresías ni borra historia. No hubo reset ni cambios de cuentas/datos clínicos preexistentes.

## Implementación y cierre local

| Parte | Implementación real |
|---|---|
| Contratos y calendario | `lib/care/instructions.ts`; contrato SQL generado por `scripts/generate-care-instruction-contracts.mjs`. Datos desconocidos nullable, transcripción literal y fin inclusivo comprobados. |
| Esquema y permisos | `202610140001_care_instructions.sql` y `202610140002_care_instruction_contracts.sql`, aditivas. Instaladas en Supabase local habitual `batagris`, API 55321 / Postgres 55322, y posteriormente en Cloud Frankfurt. Historial cotejado con los archivos finales; [registro local](evidence/cu-02/migrations.json) y [Cloud](evidence/cu-02/cloud-migration.json). CU-01 sin modificaciones retroactivas. |
| API | `lib/care/instruction-server.ts`, `lib/care/request-origin.ts` y rutas bajo `app/api/care/circles/[circleId]/instructions/`. JSON acotado a 64 KiB; comprobación de origen en mutaciones; sesión ordinaria y autorización repetida. |
| Archivos | `lib/care/attachment-validation.ts`: `sharp` decodifica JPEG/PNG (hasta 24 megapíxeles); `pdf-lib` parsea PDF (hasta 100 páginas) y rechaza cifrado/acciones activas. MIME, extensión, firma, tamaño y hash cotejados. Sin interpretación clínica. |
| UI | `instruction-editor.tsx`, `instruction-summary.tsx`, `instructions-panel.tsx`, `care.css`; portal existente conserva el editor ante sondeos exitosos y lo bloquea/oculta ante permiso incierto. |
| Contratos / SQL / navegador | `check-care-instructions.mjs`, `supabase/tests/care_instructions.sql`, `check-care-instructions-sql.mjs`, `check-care-instructions-browser.mjs`. Todos aprobados. |
| Referencia | `capture-care-instructions-prototype.mjs`; original aislado, servicios externos bloqueados, anchos 320/390/1440. Evidencia independiente de CU-01. |
| Comparación final y teclado | `check-care-instructions-visual.mjs`: Tab/Enter/Espacio, foco de medicación/indicación/cambio de estado y retorno desde revisión. Métricas originales/implementadas y 15 combinaciones de galería comprobadas. |

El recorrido probado entra con titular/cuidador, selecciona paciente, carga y revisa, guarda, consulta desde otra sesión, corrige con nueva revisión, suspende/reanuda y archiva. Incluye PNG/PDF/JPEG reales, conservación del respaldo histórico al reemplazar, descarga autorizada y limpieza física de un pendiente vencido. Dos hospitales con pacientes homónimos, miembros múltiples, roles de personal sin membresía, revocación con el mismo JWT y hospital inactivo quedaron cubiertos con Auth/Postgres/Storage locales reales.

La suite de navegador aprobó 10 grupos integrales y 18 estados axe sin infracciones. Se conservaron capturas, árboles accesibles y métricas a 320/390/1440. Pasaron lint (0 errores, 10 advertencias preexistentes), build/TypeScript, regresión CU-01 (14 grupos y 5 complementarios), contratos/SQL de `voice.v1`, hospitales y agenda. Los fallos de respuesta y demoras se inyectaron de forma controlada; no se simularon persistencia ni autorización del producto.

Decisiones concretadas durante implementación: una reserva admite reintentar el mismo archivo inmutable; como máximo 20 reservas vigentes por cuenta/círculo. Storage solo concede lectura de bytes autenticada, no creación de URLs firmadas ni listado de objetos. La limpieza usa las operaciones reales `delete` y `delete_many` de Storage. Un fallo transitorio de descarga devuelve error recuperable; si se perdió permiso, el resultado es el genérico de acceso no disponible. El contraste del texto rosa se ajustó a `#9D315A`; los controles tienen al menos 44 px y el formulario pasa a una columna en 320 px. Son adaptaciones verificadas, no nuevos módulos.

La publicación está completada. Límites de verificación y operación: no se usó lector de pantalla real ni dispositivos móviles físicos; la eliminación física global de pendientes de círculos sin miembros activos requeriría su propia política operativa. Actualmente vencen y quedan inaccesibles; su limpieza física es oportunista. No se promete antivirus ni verdad clínica de la transcripción. El recorrido autenticado integral se probó localmente; en Cloud se verificaron esquema, permisos, integridad y acceso público sin usar cuentas reales. **CU-03 a CU-09 siguen pendientes.**
