# CU-04 — Continuidad y traspaso histórico

**Estado vigente al 14/10/2026:** CU-04 está implementado, probado y publicado en la aplicación y Supabase habituales. [Publicación y comprobaciones](evidence/cu-04/PUBLICACION.md). **Para el próximo segmento, usar [CU-05_CONTINUIDAD.md](CU-05_CONTINUIDAD.md).** El [plan y cierre](CU-04_NOVEDADES_RESUMEN.md), los [contratos](evidence/cu-04/CONTRATOS.md), la [evidencia y reproducción](evidence/cu-04/README.md) y [ESTADO.md](ESTADO.md) reemplazan el pedido de implementación de abajo. No volver a implementarlo desde este traspaso ni retroceder a los commits de CU-03.

Tres migraciones aditivas `202610140005/006/007` aplicadas en local y, tras la autorización expresa posterior del usuario, en Cloud; historiales cotejados por SHA-256, sin pendientes. Commit de aplicación `bbecb06`, subido a `origin/main` y desplegado en Vercel READY; comprobación pública aprobada. CU-01 a CU-04 publicados; CU-05 a CU-09 pendientes. El pedido histórico de abajo tenía un límite local que la autorización posterior amplió solo para publicar CU-04.

Se mantienen los límites de CU-03. La novedad no cambia check-ins; preparación no comparte; publicación usa una versión guardada exacta y una autorización administrativa vigente. Retirar fuente, retirar publicación y revocar destinatario son operaciones distintas. Los avisos al médico solo reflejan cambios en fuentes incorporadas, sin acceso al diario completo. La salida del publicador del círculo no retira automáticamente publicaciones; otro miembro activo puede retirarlas y administración puede revocar al destinatario.

## Traspaso previo a la implementación (histórico)

Traspaso preparado el 14 de octubre de 2026, sobre **CU-03 publicado**, commit de aplicación `d182a6961d16c487953c1de785b59c9c87476975`. **En ese momento CU-04 estaba pendiente**: este traspaso preparaba su definición e implementación, no agrega novedades, resumen ni acceso médico al contenido del círculo. El [estado vigente](ESTADO.md) y la [publicación de CU-03](evidence/cu-03/PUBLICACION.md) identifican el cierre y su evidencia. Revalidar siempre el repositorio y Cloud; las referencias históricas no indican retroceder.

## Punto de partida

- Repositorio `/home/mat/Work/bata-gris`, rama `main`, remoto `BataGris/bata-gris`.
- Misma aplicación, Supabase Auth y base actuales. Cloud `batagris-frankfurt`, ref `mvqonjpsxzrxevtgpgjv`; web `https://batagris.vercel.app`. No conectar Supabase separado, Netlify ni servicios del HTML.
- CU-01: cuentas, invitaciones administrativas, círculos/membresías, revocación y selección explícita de ficha/hospital.
- CU-02: indicaciones manuales revisadas (`manual_family`), fuente y texto recibidos, pauta estructurada si se conoce, revisiones inmutables, mantenimiento y adjuntos privados. Referencias publicadas: `2ba1656` y cierre `303d8c6`.
- CU-03: organización explícita ligada a indicación y versión, ocasiones derivadas en PostgreSQL, resultados compartidos corregibles y conservación del pasado. Migraciones `202610140003` y `202610140004`. Los horarios organizados por la familia no alteran la fuente profesional.
- Flujo médico vigente `voice.v1`. La membresía del círculo no concede acceso a consultas, audio o documentos médicos. El rol médico/secretaría/administración tampoco concede lectura del cuidado.

## Alcance que corresponde a CU-04

Según CU-00 y el índice, CU-04 agrega **novedades y resumen del período para el médico**, sobre paciente y fechas explícitas. El diario reúne relatos de síntomas, cambios, dificultades, acontecimientos positivos y preguntas. Es información declarada con autoría y fecha; anotarla no significa notificar a un médico.

El resumen debe reunir las indicaciones que correspondieron al período, sus versiones, ocasiones y resultados declarados, falta de registro, cancelaciones, novedades y preguntas. Debe permitir reconstruir las fuentes. No depende de IA ni incorpora automáticamente información a una consulta confirmada, diagnóstico, examen físico o hallazgo profesional.

Antes del código, crear `docs/cuidador/CU-04_NOVEDADES_RESUMEN.md` y resolver explícitamente:

1. Recorrido de carga, consulta, corrección y retiro de novedades; fechas conocidas con su precisión, autoría y conservación de versiones.
2. Períodos inclusivos, zonas horarias y límites de consulta; fuentes que pertenecen a cada período y cómo se presentan datos faltantes o contradictorios.
3. Resumen dinámico o snapshot versionado, trazabilidad y efecto de correcciones posteriores. Definir si se comparte una versión concreta y qué se conserva.
4. Exposición al médico autorizado del hospital: quién habilita/consulta, proyección mínima, revocación y auditoría. CU-03 no implementó estos permisos. No inferir lectura global por rol ni entregar tablas del círculo. Consultar una contradicción material de permisos o significado antes de implementarla.
5. Alcance de exportación y selección/confirmación para compartir. El índice no fija por sí solo formato, canal, envío ni automatización. No prometer envío o lectura sin mecanismo verificado.
6. Contratos estrictos, RPC/RLS, idempotencia, recibos reconciliables, concurrencia, rutas, interfaz, accesibilidad, pruebas y activación.

## Invariantes de CU-03 que debe consumir el resumen

- Fuente exacta: `care_schedules.instruction_id` + `source_version`, con revisión CU-02 inmutable. No reinterpretar el pasado con la revisión actual.
- Identidad de ocasión: programación + `key`. Las ocasiones programadas se derivan; las condicionales declaradas se guardan en `care_condition_occasions`. No exigir filas materializadas para cada día.
- `care_generate` y `care_follow_occasions` son helpers privados. Las RPC de producto revalidan permisos. Consultas de hasta **31 días**, lista de programaciones paginada de 100: un resumen mayor requiere recorrido acotado y completo, sin truncamiento silencioso.
- Calendario compartido IANA, fechas y momentos sin hora separados de instantes; intervalos transcurridos desde ancla distintos de repetición local. DST ambiguo/inexistente queda cancelado explícitamente. No inventar horas ni recurrencias.
- `care_declarations`: revisión creciente por ocasión, resultado vigente único y versiones anteriores. `outcome=null` es retirada, conserva historia. `recordedAt` técnico es distinto del día/instante declarado.
- Sin registro no es no realizada. Una condición no declarada no genera obligaciones. No contar canceladas en denominadores ni ocasiones futuras como incumplimientos. Cero denominador significa «Sin ocasiones». No promediar porcentajes con denominadores distintos.
- Cierres en `care_schedule_closures`: cambios relevantes, suspensión y archivo de CU-02 cierran en la misma transacción. Las fechas y resultados pasados permanecen; los registros existentes no se borran al cancelar. Los momentos sin hora conservan el día de un cierre intradía. Reemplazo empieza en una fecha futura; una zona se conserva por indicación.
- Sondeo de 15 segundos/foco/cambio de día no desmonta formularios. Permiso incierto bloquea/oculta. Logout, revocación, cambio de cuenta/paciente y respuestas tardías no conservan contexto de otra persona. Sin caché de salud, autosave al salir ni cola offline.

## Lecturas y código

Leer `README.md`, `CLAUDE.md` e instrucciones aplicables; `docs/ux/VOICE_CONSULTATION.md`; `docs/AI_GUARDRAILS.md`, `docs/CLINICAL_SAFETY.md` y `docs/SECURITY_AND_PRIVACY.md`; `docs/cuidador/README.md`, CU-00, CU-01, CU-02, CU-03 y `ESTADO.md`; evidencias de publicación y correspondencia de CU-02/CU-03.

Contrastar `lib/care/{contracts,instructions,instruction-server,server,request-origin,follow-up}.ts`, componentes de `components/care/`, `app/cuidado/`, `app/api/care/`, migraciones y pruebas `care_access`, `care_instructions`, `care_follow_up`, generadores de contratos y scripts de verificación. La lectura médica del futuro resumen requiere estudiar los permisos hospitalarios vigentes; no reutilizar contratos históricos como si fueran capacidades activas.

Referencias obligatorias de producto/UI: `el HTML de referencia de la CEO` y `/home/mat/Work/Bata_Gris_resumen.pdf`. Recorrer las secciones de diario/novedades y resumen del original en navegador aislado, con datos ficticios y llamadas externas bloqueadas/simuladas. Omitir binarios embebidos al leerlo; revisar funciones redefinidas y selector de persona. Conservar DM Sans/Syne locales, paleta, tarjetas, jerarquía, navegación inferior móvil/lateral escritorio y contexto visible. Comparar 320/390/1440 y documentar adaptaciones; no copiar fallos de aislamiento, período, privacidad o éxito basado en localStorage.

## Verificación y límites operativos

Supabase habitual local API 55321 / Postgres 55322. Aplicación local con `node scripts/serve-care-local.mjs build` y `start`, puerto 3125 y claves pagas deshabilitadas. El [recorrido CU-03](evidence/cu-03/README.md) explica fixtures y credenciales privadas en `/tmp`; revalidar su disponibilidad sin publicarlas. No resetear bases.

Crear evidencia propia `docs/cuidador/evidence/cu-04/`; dirigir las regresiones de entregas anteriores a una subcarpeta nueva. Probar persistencia y permisos con Auth/Postgres locales reales, reloj controlable para fechas, correcciones/historia, homónimos/círculos/hospitales, acceso directo API/RPC/tablas, revocación con el mismo JWT, cuenta/hospital inactivo, carreras, doble envío/respuesta perdida y aislamiento al navegar. Distinguir servicios reales de fallos inyectados. Ejecutar lint/build, contratos generados, nuevas suites y regresiones pertinentes CU-01/CU-02/CU-03, voice.v1, hospitales y agenda; comparar accesibilidad/UI.

No incorporar CU-05 a CU-09: IA/OCR/voz, notificaciones/push/WhatsApp/correo, publicación desde consultas, asignación/relevos, bienestar privado o comunidad. No modificar agenda institucional ni dar recomendaciones de dosis. La purga global pendiente de adjuntos CU-02 sigue fuera de este segmento. No usar cuentas reales, APIs pagas ni enviar mensajes. Migraciones nuevas/aditivas; no editar las publicadas. **La autorización de publicación de CU-03 no autoriza publicar CU-04.**

## Pedido para pegar en la nueva sesión

> Implementá exclusivamente CU-04 — Novedades y resumen del período para el médico — en `/home/mat/Work/bata-gris`. Leé y seguí `docs/cuidador/CU-04_CONTINUIDAD.md`, `ESTADO.md` y sus referencias; revalidá git y preservá cambios. Esta sesión está autorizada a definir el plan detallado de CU-04 e implementarlo con código, migraciones aditivas, interfaz y pruebas locales. Escribí `docs/cuidador/CU-04_NOVEDADES_RESUMEN.md` antes del código y después ejecutá el plan. Usá la aplicación y Supabase actuales, conservá voice.v1 y los invariantes de CU-01/CU-02/CU-03. Revisá directamente el HTML y PDF indicados, reproducí sus segmentos con las adaptaciones de seguridad/semántica y verificá 320/390/1440. Resolvé decisiones técnicas rutinarias; consultá contradicciones materiales de permisos, significado o alcance. No uses cuentas reales, servicios del prototipo, APIs pagas ni envíes mensajes; no resetees bases, apliques migraciones remotas ni hagas push/despliegue. Dejá evidencia propia, estado actualizado, recorrido reproducible y límites reales. CU-05 y siguientes permanecen pendientes.
