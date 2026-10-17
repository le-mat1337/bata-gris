# CU-06 — Recordatorios efectivos y preferencias

Plan escrito antes del código el 16/10/2026. Base revalidada `c4917c2`, árbol limpio, sin AGENTS.md aplicable. Implementación y pruebas locales autorizadas; publicación, migraciones Cloud, suscripciones reales y envíos externos requieren autorización independiente. CU-07/08/09 quedan fuera. CU-05 conserva proveedor deshabilitado y aceptación pendiente de foto/voz física; sus cinco llamadas autorizadas están agotadas.

## Canal y recorrido

Web Push estándar, VAPID y cifrado `aes128gcm`, mediante `web-push` en un route handler Node del despliegue Next existente. Servicios push del navegador; ninguna plataforma de mensajería adicional. PostgreSQL `pg_cron` + `pg_net` invocan un worker privado cada minuto. Cola, configuración, credencial, funciones y permisos propios de cuidado; no se reutiliza la cola médica.

Seleccionar paciente → Recordatorios → comprobar capacidad → explicar privacidad → pulsar Activar este dispositivo → permiso del navegador → suscripción → registro servidor comprobado → elegir organización concreta y dispositivos propios → vista previa calculada en servidor → confirmar. El permiso concedido sin registro servidor no significa activación. Un dispositivo registrado sin programaciones elegidas no tiene avisos. Denegación no vuelve a abrir un diálogo: se explica cómo revisar ajustes. Cuidado manual disponible siempre.

Desde Seguimiento se enlaza a Recordatorios. Se muestra pauta recibida literal y organización CU-03, paciente/hospital, zona, fechas, momentos de aviso y dispositivos. Se puede pausar cuenta, habilitar/pausar paciente, activar/desactivar una organización, quitar este u otro dispositivo propio y consultar próximos avisos e historia técnica propia. No se exponen recepción/apertura de otros integrantes. Dos familiares o dispositivos pueden elegir la misma ocasión; no se asignan responsables.

## Matriz de consentimiento

| Nivel | Persistencia y efecto |
|---|---|
| Cuenta | Interruptor personal de pausa, versionado; habilitarlo no selecciona pacientes. |
| Paciente | Preferencia ligada a membresía exacta; habilitación explícita; no se transfiere al cambiar paciente ni reautorizar. |
| Organización | Preferencia versionada por cuenta/membresía/programación; lista explícita de dispositivos y horas de aviso de posiciones sin hora. Nueva organización requiere nueva revisión. |
| Navegador/instalación | Suscripción y nombre elegido, hasta cinco dispositivos activos por cuenta. No activa otros dispositivos. |
| Sistema operativo | Permiso independiente. `granted` no identifica la cuenta ni demuestra entrega. |

No hay anticipación, silencio horario, posponer, insistencia, escalamiento, correo, SMS, WhatsApp ni avisos médicos. Un aviso inicial por ocasión y dispositivo seleccionado.

## Tiempo y fuente de verdad

`care_follow_occasions` y `care_generate` siguen siendo el único motor. Se conserva `schedule + key`, círculo, indicación y `source_version`; los trabajos derivados no crean ocasiones. Una ocasión con instante usa ese instante. Cada posición sin hora exige HH:mm elegido como **hora personal de aviso**, en la zona original; no se escribe en la pauta ni en la ocasión. Se usa el mismo motor CU-03 con una configuración puntual derivada únicamente para resolver ese reloj local y sus anomalías DST. Horas ambiguas/inexistentes se omiten con razón visible; no se desplazan ni duplican. Intervalos mantienen duración absoluta, inicio/fin inclusivos y medianoche. No se generan avisos periódicos de condiciones: las condiciones CU-03 se declaran ya ocurridas con resultado; esta entrega las informa como no elegibles para avisos iniciales.

Reloj de PostgreSQL exclusivamente. Helpers privados admiten reloj controlado para pruebas del operador; las RPC públicas no aceptan `now`. Activar, reanudar o cambiar preferencia fija un nuevo piso de tiempo; no recupera horarios pasados. Zona del teléfono/viaje no modifica la organización. Presentación siempre en zona de origen.

Horizonte finito de siete días, renovación cada minuto en lotes de preferencias ordenadas por última generación; no se limita a la primera página pública de cien programaciones. Jobs vencen quince minutos después del horario. Recuperación de worker solo considera esa ventana y respeta el piso de activación. TTL enviado al proveedor es el remanente; el SW descarta avisos vencidos usando el reloj del dispositivo como protección adicional, nunca como autoridad de programación. No garantía de puntualidad; restricciones del SO, red y ahorro de batería pueden impedir presentación.

## Datos, contratos y permisos

Contratos estrictos Zod + JSON Schema SQL nuevos (`care-reminder.v1`). Tablas privadas de cuenta/paciente/preferencias y sus revisiones, dispositivos, operaciones idempotentes, trabajos, intentos y configuración operativa. RLS y grants directos revocados, `search_path=''`. Las rutas de contenido usan sesión ordinaria, origen, cuerpo acotado, respuestas privadas no-store y RPC propias. Actor no elegible por el cliente. Alta de suscripción y desvinculación por cookie son excepciones servidor acotadas: actor comprobado y hash de cookie HttpOnly aleatoria, nunca destinatario arbitrario público.

Identidad lógica única `(programación, key, cuenta, dispositivo)`, independiente de versión de preferencia. Recibos por cuenta/operación/hash, versión esperada y confirmación revisada. Respuesta perdida conserva el comando y permite repetirlo idéntico; no cambia UUID automáticamente. Preferencias son personales; ninguna RPC revela endpoints/keys ni dispositivos de otro miembro. Máximo cinco dispositivos, 200 selecciones activas por cuenta, 120 autorizaciones de envío por dispositivo y 300 por cuenta en una ventana móvil de 24 horas. Lotes con turnos entre cuentas, sin selección permanente de la primera cuenta.

Endpoints: HTTPS, sin credenciales, puerto alternativo, fragmento ni redirección; solo hosts/rutas de los servicios Chrome/Firefox/Apple admitidos. No IP, localhost, metadata ni destino aportado fuera de esos proveedores. Se valida también inmediatamente antes de enviar. El sumidero local existe en el harness que sustituye transporte, nunca como excepción pública a la validación. Clave privada VAPID/credencial del worker solo en servidor; clave pública VAPID identifica al emisor y se comparte para crear suscripción. Errores solo con códigos cerrados, sin cuerpos del proveedor, claves, endpoints o salud.

## Dispositivo compartido y sesiones

Una cookie técnica HttpOnly/SameSite del navegador contiene un secreto aleatorio, sin fingerprinting. La base conserva su hash; el navegador/SW conserva únicamente ID opaco de dispositivo habilitado. Un endpoint tiene una sola asociación; reutilizar uno ligado a otro navegador se rechaza. Vinculación/sustitución/desvinculación son transacciones idempotentes. Cambiar de cuenta desactiva la asociación previa y nunca transfiere sus selecciones. Una activación en la cuenta nueva es explícita. Un payload incluye ID de dispositivo para descartar mensajes de asociaciones anteriores.

Cerrar pestaña no desactiva. Sesión expirada tampoco desactiva: el aviso es genérico y abrir requiere login. Logout explícito intenta deshabilitación local (estado técnico del SW, cierre de notificaciones propias y unsubscribe) y confirma baja remota solo cuando el servidor la registra. El servidor de logout también desvincula mediante la cookie, incluyendo salida desde el ámbito médico. Ante red/DB caída se informa que la baja remota/cierre no están comprobados; no se presenta como éxito. Ninguna operación afecta otros dispositivos. Revocación del vínculo invalida preferencias de esa membresía; ban de cuenta invalida sus dispositivos; hospital deshabilitado detiene preferencias de ese ámbito. Rehabilitar no resucita autorizaciones antiguas.

## Programación, autorización final y carreras

Cron materializa en lotes, reconcilia cancelaciones/vencimientos/leases, limpia retención y llama al worker solo si la configuración está habilitada. Worker autenticado con secreto dedicado de al menos 32 caracteres, cuerpo vacío estricto, sin payload/destinatario/job arbitrario; reclama hasta ocho trabajos por invocación. Lease de 60 segundos con token aleatorio. Reclamar no significa enviar ni consume intento.

Antes de cada llamada externa, RPC de autorización final bloquea círculo → hospital/cuenta → preferencias/dispositivo → trabajo, compatible con CU-01/02/03, y revalida acceso exacto, estado actual, cierre, resultado vigente, versión, dispositivo y vencimiento. Persiste intento y autorización antes de salir de la transacción. Una revocación confirmada antes de ese punto impide envío. Una posterior puede dejar un mensaje en tránsito: se conserva motivo/instante y resultado real del intento, sin prometer recuperarlo.

Estados: `scheduled` (programado), `processing` (reservado), `accepted` (aceptado por servicio), `temporary_failure`, `permanent_failure`, `uncertain`, `cancelled`, `expired`. No se llama entregado/mostrado/leído a HTTP 201. No se registra telemetría de lectura humana. Apertura autenticada puede registrar solamente solicitud de apertura autorizada, nunca cumplimiento.

Lease agotado antes de autorización externa se puede reclamar otra vez. Después de autorización sin resultado durable pasa a incierto, sin reintento automático. Timeout, respuesta ilegible o respuesta perdida también incierto. HTTP 429/5xx explícitos son fallos temporales, hasta tres intentos, esperas de 60 y 180 segundos, siempre dentro del vencimiento y cuotas. 404/410 invalidan suscripción; otros rechazos definitivos terminan. `Topic` Web Push y `tag` de notificación derivan del ID estable para reducir duplicados; no prometen exactamente una vez. Resultado tardío solo finaliza el token de intento correspondiente.

## Cancelación y declaraciones

Desactivar/pausar, quitar dispositivo, perder acceso, ban/hospital inactivo, suspensión/archivo/cierre actual, ocasión cancelada o vencimiento impiden nuevas autorizaciones. Cierre futuro permite ocasiones previas al cierre. Edición de nota/fuente/profesional/adjunto sin cierre no cancela por diferencia de versión. Nueva organización nunca hereda preferencia. Reconciliación periódica conserva razones; la autorización final aplica aunque cron aún no haya reconciliado.

`done` y `not_done` vigentes, de cualquier integrante, cancelan pendientes de esa ocasión. `outcome=null` es retirada: solo se reconsidera un aviso futuro todavía válido y nunca intentado. Corrección, retirada o cambio de preferencia no revive avisos intentados/aceptados/inciertos/vencidos ni horarios ya pasados. Cambios sobre trabajos futuros nunca intentados pueden reprogramar la misma identidad con evento técnico, no otra fila equivalente. Historia de intentos/cancelación conservada.

## Aviso y apertura

Texto genérico: «Tenés un recordatorio en BataGris. Abrí la app para verlo», adaptado únicamente por preferencia es-AR/es-MX/es-ES existente. Payload mínimo: versión, UUID opaco de aviso/dispositivo, vencimiento e idioma. Sin paciente, fármacos, dosis, síntomas, profesional, notas, documentos, foto/audio, tokens ni secretos. Acción única abre `/cuidado/avisos/<uuid>`.

Retorno de login amplía la lista permitida solo con esa ruta exacta; preserva invitaciones y destinos por roles, sin aceptar URL externa, query adulterada ni usar `next` como permiso. Servidor resuelve aviso propio, membresía original, cuenta/hospital y ocasión exacta. Contexto visible antes de ofrecer ir al registro CU-03; cambios/cancelación se explican. Cuenta equivocada o acceso revocado: respuesta genérica sin datos. Abrir, cerrar, recibir o fallar no escribe declaraciones, novedades, indicaciones, resúmenes ni consultas.

SW en `/care-sw.js`, alcance `/`, sin handler fetch, Cache API ni caché de salud/offline. Manifest e iconos locales estáticos, excepciones públicas exactas; APIs privadas no se abren. Actualización de SW sin migrar salud. IndexedDB técnico contiene solo dispositivo activo/inactivo; ningún token de sesión, pauta o identidad personal. Suscripción nativa administrada por navegador. No reproducción automática de audio.

## UI, compatibilidad y fuentes

Referencia directa HTML/CSS/JS/PDF leída, con binarios omitidos: `renderTramites`, `tramiteCompartir`, `crearRecordatoriosPerfilCuidador`, `crearRecordatoriosTrasplante`, `renderRecordatorioGastos`, tarjetas, hábitos, selector/navegación y redefiniciones. Sus pendientes y enlaces WhatsApp/mailto no prueban envío externo. No se copian hitos de trasplante, prevención, gastos o trámites. Pantalla de dispositivos/permisos nueva sobre patrones existentes: DM Sans/Syne locales, lavanda, tarjetas/etiquetas, acordeón y revisión modal, controles ≥44px, teclado/foco/Escape, 320/390/1440. Recorrido aislado del original con red, micrófono, reconocimiento y notificaciones bloqueados.

Reutilizar `CareReader`, idioma y coordinador CU-05 para guía/revisión/errores. No cambiar texto original ni activar proveedor remoto. Sondeo exitoso conserva edición/foco; incertidumbre oculta/bloquea y detiene audio; cambio de paciente/cuenta/logout descarta respuestas tardías. Sin guardado al cerrar.

Fuentes oficiales verificadas para la elección: [Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API), [Notifications API](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API), [Service Workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API), [Manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest), [WebKit iOS/iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [Safari 16.4](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/), [web-push Node](https://github.com/web-push-libs/web-push), [Supabase Cron](https://supabase.com/docs/guides/cron). HTTPS (localhost de pruebas es contexto seguro), permiso por gesto, instalación en pantalla de inicio para iOS/iPadOS 16.4+, Safari macOS compatible, Chrome/Firefox escritorio/Android según capacidades detectadas. Navegador embebido/incógnito/políticas corporativas pueden impedirlo. Documentación no constituye prueba física.

## Retención, operación y verificación prevista

Secretos de suscripciones desactivadas/invalidas se eliminan inmediatamente. Metadatos de dispositivo sin usar se anonimizan a 30 días; trabajos terminales, intentos, eventos, recibos y revisiones técnicas se eliminan a 90 días. Identidad de avisos futuros/activos se conserva. Limpieza acotada periódica; backups/WAL no son purga instantánea. La salud permanece en tablas CU-02/03 existentes con su política, sin copia en payloads.

Configuración separada: `CARE_PUSH_ENABLED`, claves VAPID pública/privada/contacto, `CARE_PUSH_WORKER_SECRET`, fila privada de cron. Estado disponible exige configuración y latido reciente de scheduler/worker; variables ausentes no fabrican éxito. Activación futura: aplicar nuevas migraciones → publicar código deshabilitado → configurar claves propias/cron → verificar latidos → prueba externa autorizada → habilitar. Desactivar despacho en DB y entorno; mantener cuidado manual. Rotar secreto de worker en ambos lados; rotar VAPID exige volver a vincular suscripciones y revisar selecciones. Recuperar sin ráfaga, respetando ventanas/pisos.

Pruebas con Auth/Postgres locales reales, fixtures nuevas y proveedor HTTP local controlado; no reset ni datos reales. SQL/generadores: calendarios CU-03, DST, horas sin hora, >100, renovación/idempotencia, permisos/IDs ajenos, revocación con JWT, notas vs pauta, cierre futuro, declaraciones/retirada, bajas y reautorización. Concurrencia real: dos workers, lease, reinicios antes/después de envío, aceptación con respuesta perdida, cancelación durante reserva/despacho, cuotas/turnos. Navegador: permiso/soporte y fallos simulados, dos cuentas/dispositivos, respuesta perdida/commit, logout offline, retorno de login/roles, privacidad, foco/sondeo/Escape/idiomas y capturas. Cron local con UI cerrada demuestra independencia del frontend.

Evidencia nueva en `evidence/cu-06/`; jamás sobrescribir CU-01–05. Lint, build/TypeScript, contratos/generadores, SQL y regresiones CU-01–05/voice.v1/hospitales/agenda pertinentes sin suites pagas. Separar motor real, transporte HTTP al sumidero, push/presentación simulados y pruebas físicas/externas pendientes. Preparar caso externo genérico con dispositivo, número de avisos y costo antes de solicitar autorización. Estado final deberá reflejar evidencia obtenida, nunca declarar validación de punta a punta por una simulación.

## Resultado de implementación

Implementado en esta sesión con seis migraciones aditivas `202610160001`–`006`, solo locales, y endpoints/componentes propios de CU-06. El cierre de sesión usa alcance local de Auth y no invalida otras sesiones/dispositivos. La revinculación de un dispositivo desactivado o con endpoint/clave nuevos quita ese dispositivo de selecciones anteriores y exige revisión, preservando otros dispositivos e historia. Mantenimiento/generación omiten dispositivos bloqueados por otros procesos y los reconsideran periódicamente.

[Evidencia y alcance de cada prueba](evidence/cu-06/README.md), [contratos](evidence/cu-06/CONTRATOS.md), [operación](evidence/cu-06/OPERACION.md), [correspondencia visual](evidence/cu-06/CORRESPONDENCIA.md). Estado: **implementación local comprobada; entrega real pendiente**. No se publicaron cambios ni se migró Cloud, no se creó una suscripción real ni se consumieron APIs pagas. [Prueba externa concreta preparada](evidence/cu-06/PRUEBA_EXTERNA.md); [traspaso futuro CU-07](CU-07_CONTINUIDAD.md).

El cron periódico real local pasó con la interfaz cerrada: una ocasión futura produjo un intento y aceptación durable del sumidero cifrado, sin escrituras de cuidado. Se comprobaron el orden configuración → trabajos del cron y la omisión de dispositivos ocupados durante mantenimiento. Al finalizar se apagó el despacho de prueba y se dejó la app normal sin proveedores activos.

## Publicación autorizada después de la implementación

El usuario autorizó posteriormente commit, migraciones Cloud, push y preparación de CU-07. Se publicó `3d3e98a`, se aplicaron y verificaron las seis migraciones en el Supabase existente y Vercel quedó READY con 55 controles públicos aprobados. El despacho y CU-05 remoto permanecen deshabilitados; entrega externa/física pendiente. [Registro de publicación](evidence/cu-06/PUBLICACION.md), [traspaso CU-07](CU-07_CONTINUIDAD.md). El corte local de las secciones anteriores y sus archivos de evidencia se conserva como antecedente.
