# CU-07 — Inicio de una nueva sesión

Este traspaso prepara **CU-07: entrega desde consultas médicas confirmadas**. CU-07 no está implementado. La sesión anterior implementó CU-06 y el usuario autorizó después su commit, migraciones Cloud y push. Esa autorización no se extiende a publicar CU-07, activar proveedores ni enviar notificaciones reales.

## Punto de partida

Repositorio `/home/mat/Work/bata-gris`, rama `main`, remoto `BataGris/bata-gris`. Commit de implementación CU-06: **`3d3e98a`**. El cierre documental posterior registra publicación y verificación en [PUBLICACION.md](evidence/cu-06/PUBLICACION.md). Revalidar `git status`, HEAD y remoto; no volver a estos commits ni descartar cambios nuevos.

- CU-01: cuentas propias, invitación administrativa a fichas existentes, círculos/membresías y revocación por vínculo. Solo administración habilita/revoca accesos.
- CU-02: carga familiar revisada, texto recibido/fuente/profesional declarados, revisiones inmutables, corrección/suspensión/reanudación/archivo y respaldos privados.
- CU-03: organizaciones vinculadas a `instruction_id + source_version`; ocasiones PostgreSQL con identidad programación + key; resultados corregibles e historia, zonas/DST, cierres y conservación del pasado.
- CU-04: novedades compartidas y resúmenes deterministas; preview/selección/versión guardada/publicación son pasos separados. Publicación dirigida con autorización médica específica. Documentos publicados y guardados inmutables.
- CU-05: foto/dictado/texto y escucha segmentada con revisión explícita, procedencia complementaria y borradores privados de treinta minutos. Código/migraciones publicados; proveedor remoto **deshabilitado**. Calidad de foto y aceptación de voz/dispositivos físicos pendientes; cinco llamadas externas autorizadas ya consumidas. Escucha requiere voz española declarada local; sin fallback remoto oculto.
- CU-06: Web Push estándar con VAPID, SW sin caché clínica, preferencias de cuenta/paciente/membresía/programación/dispositivo, consentimiento y apertura autenticada. Cron/pg_net y worker propio, horizonte finito, lease, reautorización final, reintentos, vencimiento e incertidumbre. Seis migraciones aditivas `202610160001`–`006`, aplicadas localmente y en el Supabase existente. **Despacho deshabilitado; entrega externa/física pendiente.**

La evidencia de implementación CU-06 acredita Auth/Postgres reales, HTTP cifrado a receptor local y cron real con UI cerrada. Permisos, suscripciones, eventos push y presentación fueron simulados; no prueba recepción en un teléfono bloqueado. [Evidencia](evidence/cu-06/README.md), [operación](evidence/cu-06/OPERACION.md), [prueba externa pendiente](evidence/cu-06/PRUEBA_EXTERNA.md). La publicación posterior no modifica esos límites.

## Objetivo y alcance de CU-07

Cerrar el vínculo **médico → consulta confirmada → paciente/cuidador → cuidado cotidiano**, agregando una procedencia profesional verificable. La fuente prevista es una revisión confirmada de `voice.v1`, con paciente, profesional, consulta y versión exactos. La pertenencia al círculo no concede acceso directo a consultas, revisiones médicas, audio, borradores, PDF o notas privadas.

El plan deberá definir la selección y revisión explícita del contenido que el profesional decide publicar, su destino autorizado, la recepción en cuidado y la incorporación consciente al seguimiento. Una confirmación de consulta no equivale por sí sola a publicación. Una publicación no acredita lectura ni cumplimiento y no organiza ni activa recordatorios automáticamente.

No convertir sugerencias farmacológicas de IA en prescripciones. No inferir dosis, frecuencia, duración, horarios ni equivalencia entre una indicación familiar y otra profesional. No sustituir silenciosamente cargas familiares. El significado y origen deben permanecer visibles en lectura, historia y correcciones.

## Lecturas obligatorias

Leer `README.md`, `CLAUDE.md`, AGENTS aplicables, `docs/cuidador/README.md`, `ESTADO.md`, `CU-00_PRODUCTO.md` y los planes efectivos CU-01 a CU-06. Revisar contratos, correspondencia visual, evidencias y publicaciones pertinentes; especialmente CU-02 (fuentes/versiones), CU-03 (organización/cierres), CU-04 (publicación dirigida), CU-05 (procedencia/límites) y CU-06 (cancelación/apertura).

Leer `docs/ux/VOICE_CONSULTATION.md`, `docs/SECURITY_AND_PRIVACY.md`, `docs/CLINICAL_SAFETY.md`, `docs/AI_GUARDRAILS.md`, `docs/cuidador/evidence/cu-05/PRUEBA_EXTERNA.md` y `docs/cuidador/evidence/cu-06/PRUEBA_EXTERNA.md`. Los `*_CONTINUIDAD.md` anteriores son traspasos históricos; no mandan repetir etapas cerradas.

Fuentes originales obligatorias: `el HTML de referencia de la CEO` y `/home/mat/Work/Bata_Gris_resumen.pdf`. Leer HTML/CSS/JS por bloques, contenido dinámico y redefiniciones; omitir imágenes binarias, no funciones. Inspeccionar resumen del médico, indicaciones, organización, selección de persona y navegación. Recorrer el original aislado, con datos ficticios, red externa bloqueada y micrófono/reconocimiento controlados. No conectar su Supabase, Netlify, WhatsApp, mailto ni servicios externos.

## Código que contrastar

Cuidado: `lib/care/contracts.ts`, `server.ts`, `request-origin.ts`, `instructions.ts`, `instruction-server.ts`, `follow-up.ts`, `news.ts`, `summaries.ts`, `summary-presentation.ts`, `assistance.ts`, `assistance-server.ts`, `reminders.ts`, `reminder-server.ts`, `reminder-dispatch.ts` y `destination.ts`; `components/care/`, `app/cuidado/`, `app/api/care/`, login/logout, proxy y migraciones/generadores/SQL efectivos.

Medicina: `supabase/functions/_shared/voice/`, `lib/voice/`, `lib/consultations/`, `components/consultations/voice-workspace.tsx`, `consultation-context-panel.tsx`, páginas de consulta, `app/api/consultations/`, ruta `final-report`, funciones de confirmación/revisiones y sus permisos reales. Contrastar `consultations.status`, `voice_sessions`, `voice_revisions`, snapshot confirmado y correcciones. El flujo sigue siendo **voice.v1**; no incorporar diario, resúmenes ni datos de notificaciones a sus prompts.

Inspeccionar especialmente `care_generate`, `care_follow_occasions`, `care_schedule_changed`, `care_schedule_closures`, `care_declarations`, permisos por hospital/vínculo, publicación CU-04 y autorización final CU-06. En CU-06 se ordenan bloqueos de configuración antes de trabajos; mantenimiento/generación omiten dispositivos ocupados. Una integración nueva no debe introducir ciclos de bloqueo ni un segundo motor de recurrencias.

## Plan antes del código

Escribir `docs/cuidador/CU-07_ENTREGA_MEDICA.md` y después ejecutarlo en la misma sesión. Resolver con el código las decisiones rutinarias. Consultar únicamente contradicciones materiales de alcance, permisos o significado de datos y autorizaciones externas concretas.

Definir antes de implementar:

1. Actores autorizados, hospital/ficha/círculo destinatarios y relación con membresías e identidad del paciente. No usar nombre, correo o documento ambiguos como prueba de correspondencia.
2. Fuente médica confirmada exacta, campos que pueden publicarse, revisión/selección y consentimiento explícitos. Excluir borradores, sugerencias de IA no prescritas y contenido no seleccionado.
3. Estados separados: revisión confirmada, contenido preparado, publicación, recepción/apertura e incorporación al cuidado. Precisar qué puede comprobarse, sin etiquetar lectura humana a partir de un callback.
4. Persistencia, autoría/procedencia, snapshots, versionado, idempotencia, conflictos y acceso API/RPC/RLS. Si hacen falta cambios a CU-02, que sean aditivos y preserven la semántica y las revisiones familiares existentes.
5. Corrección/retirada/nueva versión, cambios de médico/hospital y revocación. Definir efectos sobre contenido ya visto, incorporado u organizado y conservar trazabilidad sin reescribir historia.
6. Revisión familiar antes de organizar; referencia exacta a la versión elegida; cierres de CU-03 y cancelación de CU-06 cuando corresponda. Una organización nueva exige revisión de avisos; no hereda horarios personales ni dispositivos.
7. Recorridos de médico y cuidado, errores, recepción repetida, respuesta perdida tras commit, dos pestañas, permisos inciertos y respuestas tardías. No guardar al cerrar.
8. Correspondencia HTML, accesibilidad, pruebas, migraciones, configuración, límites y procedimiento de publicación posterior. No dejar decisiones centrales pendientes mientras se implementa código que depende de ellas.

## Invariantes y pruebas

Mantener selección explícita de paciente/hospital, validación de origen y sesión, revocación con el mismo JWT, inmutabilidad de snapshots y aislamiento entre cuentas/círculos. Una cuenta con ambos roles no obtiene permisos por cambiar de pantalla. Administración gestiona acceso, no contenido clínico.

Confirmar que publicar/recibir/abrir no escribe declaraciones, novedades, resúmenes ni consultas por efectos secundarios. No cambia denominadores de CU-04. Corregir una fuente no puede alterar una consulta confirmada ni un resumen guardado/publicado. Los accesos a adjuntos permanecen privados. No persistir salud offline, añadir caché del SW ni duplicar tokens.

Probar con Auth/Postgres locales reales y pacientes ficticios: consulta borrador vs confirmada, revisión antigua vs vigente, campos permitidos, profesional/paciente/hospital equivocados, membresía revocada, cuenta/hospital deshabilitados, IDs ajenos por API/RPC/tablas, doble confirmación, dos pestañas, respuesta perdida después del commit, recuperación y conflictos. Cubrir procedencias familiar/profesional, actualización/retirada, organización previa, cierre futuro, notas que no cambian pauta y cancelación de avisos dentro del límite del canal.

Preservar DM Sans/Syne locales, paleta de cuidado, tarjetas/formularios lavanda, acordeones/modales, controles grandes y navegación inferior/lateral. Comparar 320/390/1440. Sondeo exitoso de quince segundos conserva edición/foco; permiso incierto oculta contenido; cambio de contexto/logout descarta respuestas tardías. Reutilizar idioma y coordinador de audio CU-05, sin reproducir salud automáticamente ni activar proveedores.

Ejecutar lint, build/TypeScript, contratos/generadores, SQL y regresiones pertinentes CU-01 a CU-06 y voice.v1; hospitales/agenda si se afectan rutas comunes. No ejecutar suites de proveedores pagos ni envíos reales. Separar comprobaciones reales, dobles, emulación y pruebas físicas pendientes.

## Entorno y límites de autorización

Supabase habitual local API 55321, Postgres 55322; app 3125, runner `scripts/serve-care-local.mjs`. Revalidar procesos/configuración antes de usarlos. `node scripts/serve-care-local.mjs build` y `start` vacían claves pagas y dejan proveedores deshabilitados. `--assist-fixture` y `--push-fixture` son simulaciones explícitas, no aceptación externa. Fixtures privadas CU-06: `/tmp/cu06-fixtures.json`, sin incluir credenciales en evidencia. Algunas suites revocan sus propias cuentas: preparar fixtures nuevas para cada recorrido cuando corresponda.

Evidencia nueva en `docs/cuidador/evidence/cu-07/`, sin sobrescribir etapas anteriores. `check-care-public.mjs` exige `CARE_PUBLIC_OUTPUT` propio; su destino Cloud por defecto sigue apuntando a CU-05. No ejecutar reset ni modificar migraciones publicadas. El Supabase Cloud existente es `mvqonjpsxzrxevtgpgjv` y Vercel es `batagris`; conocer esos destinos no autoriza escribirlos en la sesión futura.

La sesión CU-07 podrá implementar y probar localmente cuando el usuario use el pedido siguiente. No heredar autorización de publicación, cuentas reales, servicios push, llamadas pagas o instalación de una suscripción real. No habilitar `CARE_ASSIST_ENABLED`, `CARE_PUSH_ENABLED` ni el cron de despacho para demostrar CU-07. Los pendientes externos de CU-05/CU-06 permanecen documentados y separados.

Fuera de alcance: CU-08 (responsables/distribución/relevos), CU-09 (bienestar privado), mensajería nueva, alertas clínicas/urgencias, inferencias de riesgo, recomendaciones terapéuticas, app nativa, agenda/trámites/gastos/comunidad/comerciales, resumen generativo y purga global de respaldos CU-02.

## Pedido listo para copiar

> Implementá exclusivamente CU-07 — Entrega desde consultas médicas confirmadas — en `/home/mat/Work/bata-gris`. Leé `docs/cuidador/CU-07_CONTINUIDAD.md`, `ESTADO.md`, el producto CU-00, los planes efectivos y la publicación/límites de CU-05 y CU-06, además de las referencias obligatorias HTML/PDF. Revalidá git, instrucciones y el estado real de la aplicación y Supabase; preservá cambios y no retrocedas commits. Esta sesión está autorizada a escribir primero `docs/cuidador/CU-07_ENTREGA_MEDICA.md` y después implementarlo con código, interfaz, contratos, migraciones aditivas y pruebas locales. No te quedes en una propuesta. Agregá procedencia profesional desde una revisión confirmada de voice.v1, con publicación y recepción explícitas, permisos acotados y versiones verificables. No conviertas sugerencias farmacológicas en prescripciones ni reemplaces silenciosamente indicaciones familiares. Preservá organización/ocasiones/declaraciones CU-03, documentos inmutables CU-04, límites CU-05 y consentimiento/cancelación CU-06. Resolvé decisiones rutinarias y consultá solo contradicciones materiales o autorizaciones externas concretas. No resetees bases, edites migraciones publicadas, migres Cloud, hagas push/despliegue, uses cuentas reales, crees suscripciones reales, envíes notificaciones ni consumas APIs pagas sin autorización específica. Conservá evidencia propia en CU-07, separá real de simulado y dejá documentados configuración, revocación, recuperación, límites y recorrido. CU-08 y posteriores quedan fuera.
