# CU-09 — Bienestar personal privado

Plan escrito **antes de la implementación**, 17/10/2026. Base revalidada: `main`, HEAD `49d8ff7fe639a6de17ef42b12086a55155893fe8`, árbol limpio, sin AGENTS.md aplicable; CLAUDE.md leído. CU-01–08 conservan sus cierres publicados. Autorización: analizar, planificar, implementar y probar localmente; sin Cloud, despliegue, push Git, reset, cuentas reales, comunicaciones, proveedores pagos ni activación externa.

## Producto y acceso

`/cuidado/bienestar` es una ruta estática de cuenta, independiente de `/cuidado/[circleId]`. Acceso «Tu espacio» en la navegación personal y en la lista, incluso sin pacientes. No muestra selector de paciente: «Yo» en una ficha sigue siendo el vínculo de paciente. Una tarjeta de acceso contiene únicamente texto estático, sin preview, conteos ni actividad privada en la proyección del círculo.

Puede usarlo cualquier cuenta Auth habilitada que **ya tenga** `care_profiles`: paciente que se cuida a sí mismo, cuidador, o médico/admin/secretaría con su propio perfil de cuidado. No crea perfiles, cuentas o membresías. `care_session_read` ya distingue perfil y lista vacía, pero el acceso privado tiene su RPC propia para no depender de consultar círculos/hospitales.

Propiedad exclusiva por `auth.uid()`. Ninguna tabla personal tiene FK a círculo, paciente, hospital o membresía. Nunca se acepta un propietario del navegador. No se reutilizan Novedades, perfiles administrativos, eventos CU-08 ni asistencia por círculo.

| Actor | Contenido, detalle, listados, días, agregados, historia técnica y recibos |
|---|---|
| Autor habilitado con perfil de cuidado | Solo lo propio, con operaciones descritas aquí. |
| Otro integrante, círculo u hospital | Ningún acceso, aun con UUID conocido. |
| Médico receptor/publicador, administración o secretaría | Ningún acceso por rol laboral. Con perfil de cuidado solo su propio espacio. |
| Anónimo, cuenta globalmente deshabilitada o sin perfil | Ningún acceso. |
| Operador técnico privilegiado | La arquitectura no ofrece cifrado de extremo a extremo; no se promete impedir acceso técnico a la base. |

Texto de producto: «Este espacio es de tu cuenta. No se comparte con integrantes del círculo ni personal médico por los permisos de la aplicación». Sin promesa de atención, vigilancia, diagnóstico o confidencialidad criptográfica absoluta.

## Datos y recorrido mínimo

Entrar → confirmar zona personal si falta → elegir día → responder → revisar fecha/zona y respuestas → confirmar → consultar persistencia. Notas independientes del check-in y de cualquier paciente. Cerrar, escuchar o navegar nunca guarda.

Check-in diario: cuatro elecciones obligatorias, inicialmente vacías: sueño (`very_bad/bad/fair/good`: muy mal/mal/regular/bien), ánimo (`exhausted/sad/good/very_good`: agotada/o/triste/bien/muy bien), momento propio (`yes/no`), «no daba más» (`much/little/no`). Son declaraciones, no mediciones clínicas. Actividad personal opcional, texto inerte de hasta 300 caracteres, únicamente si momento propio es sí. Cambiar a no borra actividad del borrador y el servidor rechaza actividad escondida. No hay inferencias, defaults favorables ni valores numéricos de energía. Sin completar las cuatro respuestas no se guarda; las notas siguen disponibles.

Nota: texto inerte obligatorio de 1–4.000 caracteres no blancos, sin título, categoría médica, destinatario, adjunto ni datos personales adicionales. Día y zona de escritura salen del servidor/preferencia; no se inventa fecha de hechos dentro del relato. HTML, URLs y frases que parecen instrucciones se muestran literalmente, sin ejecutar ni enlazar automáticamente.

## Calendario e historial

Zona IANA personal explícitamente confirmada, persistida en tabla privada propia; sugerencia del dispositivo identificada como tal, nunca guardada automáticamente. Idioma CU-05 es otra preferencia. Otro dispositivo usa la zona guardada y no la reemplaza. Cambio de zona versionado/revisado afecta solo nuevos registros y «hoy», nunca mueve días históricos.

El servidor devuelve `now`, `today`, `earliestDay` y zona. Altas de check-in entre hoy−30 y hoy inclusive (31 fechas), validadas en PostgreSQL después de locks. Unicidad activa por autor+día, **sin incluir zona**, también entre dispositivos. Día y zona inmutables tras crear; correcciones de cualquier antigüedad conservan ambos. Para una fecha equivocada: eliminar explícitamente y registrar nuevamente dentro del límite de alta. Notas conservan día/zona de creación. No UTC implícito ni reloj de navegador como autoridad.

El formulario fija día, zona, versión de preferencia y día de referencia del servidor al abrir. Si cambia el día durante una edición, o la preferencia desde otro dispositivo, el guardado inicial exige actualizar referencia y volver a revisar; no mueve el borrador silenciosamente. Correcciones conservan su fecha original aunque cambie hoy. Fechas sin hora atraviesan DST como calendario; no se inventa instante a medianoche.

Historial de check-ins por ventanas de **siete fechas reales** (selector del final y navegación), con «Sin registro» en días faltantes. Permite consultar toda la historia conservada; límite de carga retrospectiva no limita lectura/corrección. Indicador mínimo: N de 7 días registrados, período explícito y respuestas declaradas en cada fecha; sin puntaje ni interpretación. Notas paginadas por fecha técnica de creación descendente y desempate por ID, 20 por página, detalle completo. El cursor usa un ID propio (incluso eliminado) y nunca revela un ID ajeno. Historia técnica paginada de 50 eventos por registro. No se cuenta ausencia como cero, incumplimiento, mal ánimo ni abandono.

## Corrección, eliminación y retención

Modelo mínimo **sin conservación de versiones anteriores de contenido**. Cada corrección requiere revisión explícita y `expectedVersion`; reemplaza el texto/respuestas anteriores y aumenta versión. La UI explica que no podrá recuperar el contenido reemplazado. Se conserva historia técnica privada de creación/corrección/eliminación (versión, acción, instante), sin snapshots ni motivos libres. Solo el autor puede consultarla mientras el registro está vigente. Tras eliminar, no se ofrece detalle/historia recuperable; el recibo propio informa la operación y estado terminal.

No hay archivo ni retirada reversible: «Retirar de la vista» ocultaría contenido conservado; «Archivar» lo conservaría para lectura posterior. Esas operaciones **no se ofrecen**. «Eliminar» elimina contenido de la base activa en la misma transacción, no solo lo oculta. Confirmación específica explica alcance irreversible para la aplicación. Sin papelera ni restauración.

Al eliminar: contenido actual=null, día/zona del registro=null; no existen revisiones de contenido, índices de búsqueda, agregados materializados, archivos, trabajos ni copias auxiliares. Listados y conteos excluyen eliminado. Se conservan ID opaco propio, clase, versión y fechas técnicas; eventos y recibos sin texto, con huella HMAC para idempotencia. Clave HMAC privada de cuenta, nunca en respuestas. La DB no conserva el cuerpo de comandos. Nada en logs/telemetría del producto. La UI elimina detalle/borrador/comando/caché en memoria y detiene lectura; otras pestañas revalidan y refrescan antes de volver a mostrar, y ante sondeo detectan versión/eliminación sin reemplazar una edición silenciosamente.

El ID eliminado es terminal. Reintentar un alta/corrección antigua devuelve su recibo histórico con estado actual eliminado, sin contenido ni ejecución. Puede crearse **otro** check-in para ese día con nuevo UUID y nueva revisión explícita (la unicidad solo considera vigentes); nunca por replay automático. Conflicto edición/eliminación exige volver a consultar. Eliminado/inexistente/ajeno da el mismo detalle no disponible; el recibo propio puede indicar que su registro ya está eliminado.

Contenido vigente se conserva hasta eliminación del autor, incluso sin vínculos o con cuenta deshabilitada. Metadatos/tombstones/recibos se conservan mientras exista la cuenta; no se purgan para volver a aceptar operaciones antiguas. Límites: 5.000 registros activos, 10.000 identidades y 100.000 operaciones por cuenta; 500 comandos confirmados en 24 h; errores completos al exceder, no truncamiento encubierto. Lecturas paginadas. No se promete eliminación inmediata de backups/WAL, copias ya vistas o dispositivos ajenos. Restauración operativa de backup requiere mantener/reaplicar tombstones y exclusiones posteriores antes de reabrir acceso; nunca usar recuperación para reactivar eliminados. No hay purga global ni borrados CU-01–08.

## Pérdidas de acceso y contexto

| Cambio | Comportamiento |
|---|---|
| Revocación de un vínculo / pérdida del último | Conserva espacio personal y contenido; pacientes se rigen por CU-01. |
| Hospital inactivo | No afecta bienestar propio; no concede acceso al hospital. |
| Rol laboral desactivado, Auth habilitada | Conserva bienestar si ya tiene perfil. Si la baja también aplica ban global, rige la fila siguiente. |
| Deshabilitación global/deleted_at | Bloquea toda lectura/escritura/recibo con el mismo JWT, incluso después de esperar locks. Conserva datos. |
| Rehabilitación | Recupera solo contenido personal conservado; nunca eliminado ni permisos/membresías anteriores. |
| Nueva membresía | No cambia propietario, historial ni configuración personal. |
| Cambio de paciente / salida de ruta privada | Misma identidad personal al volver; borrador descartado, sin autosave. Aviso visible de descarte al navegar. |
| Cambio de cuenta/logout | Desmonta contenido anterior, descarta borradores, cancela solicitudes/tardíos y audio. |
| Sesión vencida | Oculta/desmonta y pide ingreso; no cola offline. |
| Red/permisos no verificables | Oculta contenido, bloquea operaciones y detiene audio; reintento explícito. No declara pérdida de vínculo ni datos vacíos. |
| Sondeo exitoso | Conserva formulario, foco y selección; refresca datos guardados, detecta conflictos sin sobreescribir el borrador. |
| Ocultar pestaña/pagehide/atrás-adelante | Oculta hasta revalidar, cancela peticiones/audio; no reanuda lectura. Borrador solo en memoria del mismo documento/cuenta. |

Autorización por RPC privada de cuenta, sondeo cada 15 s visible y al foco/online/pageshow. No unir el éxito del círculo con el de bienestar. No almacenamiento de contenido en localStorage/sessionStorage/IndexedDB/Cache API/SW.

## Contratos, persistencia y seguridad

Cadena: componente personal → `/api/care/wellbeing` y sesión propia → RPC acotadas → tablas personales con RLS y sin grants directos a anon/authenticated/service_role. Sesión ordinaria; nunca consultas de contenido con service role. UUID compuesto con autor en claves, para que un ID ajeno no cause un conflicto revelador. Sin nuevas policies de care_profiles ni tablas compartidas.

Contrato `care-wellbeing.v1` estricto, espejo JSON Schema generado y validación semántica SQL. Acciones: zona, crear/corregir check-in, crear/corregir nota, eliminar. Autor y tiempos técnicos de servidor; cuerpo <=24 KiB, texto/enum/fecha/volumen validados (límites de texto en unidades UTF-16, coincidentes con campos/API; se prueban emojis). Lecturas: contexto privado, rango de siete días, notas paginadas, detalle/historia y recibo por operación. No exportación en CU-09.

Misma operación/cuerpo: mismo recibo; otro cuerpo: 409. Versión esperada obligatoria en correcciones/borrado/preferencia. Dos altas para un día: una sola identidad vigente y conflicto para la otra, sin upsert. Recibos no guardan texto ni respuestas y consultan estado actual por separado: un recibo antiguo no prueba vigencia.

Orden de locks exclusivo personal: advisory transaccional por cuenta → fila Auth `FOR SHARE` → estado personal → registro/evento/recibo. **Todas** las RPC de lectura/comando/recibo toman guard y revalidan después de la espera, con reloj fresco. Ban toma Auth y sus triggers existentes; ninguno toma locks personales/círculo desde CU-09. CU-09 nunca toma círculo/hospital/roles/configuración/jobs; sin ciclo CU-08. No cambiar helpers compartidos ni wrappers finales.

401 sin sesión, 404 uniforme no disponible, 400 carga inválida sin valores reflejados, 409 conflicto, 413 volumen y 503 no verificable. Todas las respuestas privadas/no-store, incluidos proxy/errores. Texto solo en cuerpo, nunca URL ni logs. Resultado incierto conserva mismo pedido en memoria y bloquea editar hasta consultar recibo/reintentar idéntico; después de recargar se consulta la lista/fecha antes de crear nuevamente.

## Lectura y asistencia

Reutilizar `CareReader`, segmentación y coordinador CU-05 con **idioma y permiso personales explícitos**, sin `CareAssistanceProvider` ni círculo inventado. Preguntas/opciones, revisión, registro, notas y mensajes escuchables por acción; pausado, detener, repetir y sección. Solo voz española declarada local por el navegador; fallback a otra española local visible, nunca remoto. Sin voz compatible: mensaje real, texto/controles disponibles. Detener al editar/eliminar, cambiar día/contexto/cuenta, perder verificación, ocultar o salir. No autoplay ni confirmación por escucha.

No existe vía privada de dictado: mostrar «Dictado privado no disponible. Podés escribir y escuchar el texto con una voz compatible». No montar capturador, abrir micrófono, SpeechRecognition ni procesar con `form=news`. Proveedor remoto permanece apagado; sin análisis generativo, clasificación, recomendaciones o detección de riesgo.

## Correspondencia con HTML

Referencia disponible durante implementación: `el HTML de referencia de la CEO`; copia legible sin binarios/token en `/tmp/cu09-cuidador-readable.html`. PDF leído localmente. Inspeccionados bloques completos CSS/HTML/JS: sc-bienestar, ci-form/ci-ok/historial/indicadores, ciCargarHist/ciGuardarHoy/ciOk/ciInit/ciEditarPrecargar, actividad, renderResumenBienestarInicio/ciRender/ciCalcularScore/ciAgente, cuidadorScoreCalcular, anotaciones/np, voz/analizador final, salud propia/apoyo/recordatorios y navegación final.

| Replicar | Adaptar | Excluir |
|---|---|---|
| «tu espacio», «¿Cómo estás vos?», DM Sans/Syne, lavanda, tarjetas radio 12, opciones grandes, edición precargada, confirmación, historial, acordeón/formulario/modal | Cuenta independiente; revisión antes de confirmar; fechas/zonas reales; sin defaults; actividad coherente; texto inerte; notas personales; eliminación efectiva; accesibilidad y contraste | Score mezclado con perfil/gastos/diario, riesgo/burnout, rachas incorrectas, apoyo fijo, estadísticas supuestamente anónimas, análisis automático/proveedor, salud propia, servicios humanos/turnos/actividades/recordatorios prometidos |

El original anuncia privacidad, pero lee/escribe `checkins` por círculo y conflicto círculo/fecha; usa localStorage y día UTC. No se importa infraestructura, secretos, datos, configuración ni SQL. El runner aislado bloqueó toda red externa, WebSocket, media, reconocimiento y notificaciones antes del primer script; datos ficticios y dobles declarados. Documentar dependencia no disponible en vez de simular aceptación externa.

## Ejecución y aceptación

1. Recorrer original aislado, capturar vacío/formulario/actividad/guardado/edición/historial/notas a 320/390/1440.
2. Contratos, tablas/RPC/grants y generador nuevos; instalador **solo CU-09** con destino local/historial/huellas, sin reset. Verificar conservación de esquema previo.
3. API de cuenta, ruta estática y navegación, revisión/modal, historial/calendario, notas, conflictos/recibos, voz local y ciclo de autorización.
4. Fixtures propias Auth/Postgres reales: A paciente, B cuidador mismo círculo, varios hospitales/círculos, rol doble médico/admin, receptor/publicador, secretaría/ajenos/sin perfil y perfil sin círculos. Reutilizar helpers de setup solo tras inspección, sin reutilizar cuentas revocadas.
5. API/RPC/tablas y helpers: UUID ajeno/inexistente, enum/extra/cuerpo/fecha, anonimato, conteos/recibos; revocación/último vínculo/hospital/rol/ban mismo JWT/rehabilitación. Dos sesiones persistentes, dos altas/ediciones, doble confirmación, edición/borrado y **transacciones bloqueadas** frente a ban; respuesta perdida tras commit y replay después de borrar.
6. Calendario: futuro, retrospección, cambio de día/zona/dispositivo, DST, días faltantes, >7 registros antiguos; actividad escondida, vacíos, texto extenso/HTML/instrucciones. Ninguna acción crea datos compartidos.
7. Marcadores ficticios únicos, huellas antes/después de tablas/proyecciones compartidas, snapshots v1/v2 y detector de cambios, directorio, perfiles administrativos, prompts/jobs/logs. Sin contenido ni metadata personal en esos dominios.
8. Navegador emulado: recarga/otra sesión A/B, teclado/foco/Escape/zoom/anchos/overflow; sondeo conserva nodo/foco, incertidumbre y tardíos, cambio de cuenta/logout/atrás/adelante, audio con doble local explícito y sin voz local. Dispositivos/voz física pendientes.
9. Lint/build/TypeScript, generador/contratos/SQL y regresiones pertinentes CU-01–08/voice.v1; hospitales/agenda por navegación compartida. Inspeccionar scripts y redirigir salidas a `evidence/cu-09/`. Detener solo servidor 3125 antes de build y reiniciar runner normal. Proveedores/dispatch apagados.
10. Completar resultado real, contratos, retención/operación/recuperación, correspondencia/capturas/galería, ESTADO/README/privacidad/límites. Cerrar programa CU-00–09 en implementación local sin inventar CU-10 ni declarar aceptación externa de CU-05/06.

## Estado de ejecución

Implementado en la misma sesión según las decisiones anteriores. Dominio `lib/care/wellbeing.ts`, servidor propio, API `/api/care/wellbeing`, ruta estática y componentes privados; entrada estática desde portal sin datos personales en contexto del círculo. `CareReader` recibe idioma explícito sin provider de círculo; notas divididas por párrafos y partes. No se agregó dictado.

Cuatro migraciones nuevas `202610170013`–`016` instaladas/verificadas únicamente en local. `013` crea tablas/RPC/grants, `014` instala el contrato generado, `015` ordena notas por creación con cursor propio estable y `016` hace coincidir los límites UTF-16 de texto entre RPC y API. La decisión de paginación cronológica se precisó durante verificación, antes de esa migración; no se modificó una migración ya aplicada. Instalador propio comprueba destino/historial/huellas sin reset. Esquema y wrappers CU-01–08 conservados.

Evidencia en [cu-09/README](evidence/cu-09/README.md): motor (6 grupos), carreras realmente bloqueadas (9), historia/fechas/retención (4), matriz de roles propios, recorrido de navegador (8), voz/doble confirmación/borrado entre sesiones (3), ciclo de autorización, aislamiento técnico (3) y PDFs/admin reales. Veintidós capturas verificadas con axe a 320/390/1440 y zoom 200%; referencia original aislada y [correspondencia/galería](evidence/cu-09/CORRESPONDENCIA.md). No se guardaron credenciales en evidencia.

Pasaron los 26 grupos de contratos/generadores/SQL CU-01–08, voice.v1 y hospitales; motores CU-07 (11) y CU-08 (8); siete suites de navegador previas incluyendo agenda. La interrupción detuvo procesos; se retomaron desde la evidencia y fixtures conservadas, sin reset. Build/TypeScript, lint y resultados exactos se registran en la evidencia. Los errores de harness iniciales fueron corregidos; no se presentan como prueba de producto. Verificación final de acceso y mensajes incluida en el cierre.

Correcciones surgidas de pruebas: nombres accesibles estables en zona/nota, check-in de hoy independiente del período histórico, notas cronológicas, recibo incierto visible sin modal bloqueante, mensaje de denegación preservado antes de cancelar petición y ocultación síncrona del modal privado en pagehide. Las comprobaciones afectadas se repitieron; no se amplió alcance funcional.

[Contratos](evidence/cu-09/CONTRATOS.md), [retención/operación/recuperación](evidence/cu-09/OPERACION.md) y [estado del programa](ESTADO.md) actualizados. Demo local y credenciales ficticias privadas en `/tmp/cu09-browser-final.json`; la cuenta owner conserva registro de hoy y notas de prueba, carer no ve su contenido y zero entra sin círculos.

**Cierre local del 17/10/2026, CU-00–09:** implementación local del alcance, sin CU-10. CU-09 no se publicó ni se aplicó en Cloud; no hubo push/deploy ni activación externa. Continúan pendientes de aceptación la foto/voz/dispositivos de CU-05, la recepción física de CU-06 y la voz real de navegador/dispositivo. Los dobles locales no acreditan esos servicios. No se declara completo el producto externo.

## Autorización posterior de publicación

El 19/10/2026 el usuario autorizó commit, migraciones Cloud y push para probar CU-09 en producción. El cierre local anterior conserva su significado histórico. Preparación, verificación y resultado de esta publicación se documentan por separado en [PUBLICACION](evidence/cu-09/PUBLICACION.md), sin activar los servicios externos pendientes.

Publicación completada: `99ee70c` enviado a `origin/main`, cuatro migraciones `013`–`016` verificadas en el Supabase existente, 103 tablas anteriores y permisos conservados, Vercel READY con alias de producción y 76 controles públicos remotos aprobados. [Recorrido autenticado preparado](evidence/cu-09/PRUEBA_PRODUCCION.md); sin cuentas ni fixtures remotas. El programa queda implementado y publicado, con aceptación externa/manual pendiente según lo documentado.
