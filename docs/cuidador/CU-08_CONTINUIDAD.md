# Traspaso a CU-08 · responsabilidades y relevos

Preparado el 17/10/2026. **CU-08 y CU-09 no están implementados.** El pedido de cierre autoriza publicar CU-07 y preparar este traspaso, no construir CU-08. Antes de empezar otra sesión, revalidar rama, HEAD, cambios ajenos, ESTADO y [publicación efectiva CU-07](evidence/cu-07/PUBLICACION.md); los identificadores históricos de este documento no sustituyen esa comprobación.

CU-07 quedó publicado: compatibilidad `25ec991` → siete migraciones Cloud `202610170001`–`007` → aplicación `0f54469`, Vercel READY y 62 controles públicos aprobados. Supabase `mvqonjpsxzrxevtgpgjv` sin migraciones pendientes. [PUBLICACION](evidence/cu-07/PUBLICACION.md) conserva evidencia y referencia al código; revalidar el HEAD documental posterior al retomar. Proveedores de asistencia y avisos siguen apagados.

## Base a preservar

CU-01 administra cuentas propias, vínculos por paciente, permisos y revocación. Solo administración habilita o revoca acceso. Un círculo corresponde a una ficha; contactos o nombres de familiares no equivalen a cuentas autorizadas. Una nueva responsabilidad nunca crea una cuenta, un vínculo ni permiso clínico.

CU-02 conserva indicaciones familiares revisadas con revisiones inmutables. CU-07 incorpora indicaciones generales con original profesional protegido: consulta/revisión confirmada `voice.v1` → publicación/elemento → incorporación compartida → indicación/revisión. No hay unión por similitud ni conversión de una carga familiar en prescripción. Ver [plan efectivo](CU-07_ENTREGA_MEDICA.md), [contratos](evidence/cu-07/CONTRATOS.md) y [operación](evidence/cu-07/OPERACION.md).

CU-03 conserva organización compartida y fuente exacta `instruction_id + source_version`. Ocasión = programación + clave estable; declaraciones tienen autor, correcciones e historia. Una ocasión sigue teniendo un resultado compartido: varias responsabilidades no deben multiplicar el denominador ni inferir cumplimiento. Los horarios no constituyen dosis prescritas. Condicionales no generan obligaciones diarias; fechas sin hora, intervalos, zonas IANA/DST y cierres mantienen sus reglas. No crear otro motor de recurrencias.

CU-06 tiene consentimiento personal y preferencias por cuenta, paciente, membresía, programación y dispositivo. Asignar una responsabilidad no puede activar avisos ajenos ni heredar consentimientos/dispositivos. Fuentes profesionales retiradas/reemplazadas invalidan nuevas organizaciones y autorización de avisos, aunque existiera un cierre futuro. Revisar el cierre efectivo, autorización final y orden de bloqueos antes de extender el modelo.

CU-04 retorna solo versiones guardadas y explícitamente publicadas al médico específicamente autorizado. `care-summary.v1` sigue legible; v2 incorpora procedencia y estado al corte. Nada del círculo se introduce en prompts clínicos. Una entrega médica no concede acceso inverso al diario ni atribuciones para distribuir el cuidado familiar.

## Alcance propio por definir en el plan CU-08

Distribución explícita de responsabilidades entre integrantes autorizados y relevos revisados. Contrastar el producto y HTML antes de elegir el alcance mínimo; no copiar relaciones ficticias ni automatizaciones del prototipo como reglas de permisos.

Antes de implementar, dejar resueltos:

- Quién puede proponer, asumir, aceptar, rechazar, transferir o cancelar una responsabilidad. Separar propuesta y aceptación cuando corresponda; la pertenencia al círculo no representa consentimiento.
- Si la responsabilidad corresponde a una indicación, organización, intervalo u ocasión, y cómo conserva la referencia exacta. Definir vigencia y cierre sin cambiar el pasado.
- Qué significa un relevo, cuándo se hace efectivo, qué ocurre mientras está pendiente y cómo evitar dos aceptaciones concurrentes o una responsabilidad sin estado comprensible.
- Qué ve cada integrante y qué ocurre ante revocación, salida, deshabilitación, cambio de paciente, suspensión/archivo y retirada/reemplazo de la fuente médica.
- Qué aparece en Inicio, organización/checklist e historia; cómo distingue responsabilidad de autoría de una declaración. No considerar falta de registro como incumplimiento del asignado.
- Qué información entra en los resúmenes nuevos, con snapshot propio y compatibilidad de v1/v2; no consultar responsabilidades actuales para reinterpretar resúmenes anteriores.
- Idempotencia, conflictos, recuperación tras respuesta perdida, concurrencia y orden de bloqueos entre círculo, organización, configuración y jobs.

La implementación debe distinguir profesional publicador, quien incorporó, quien organizó, quien asumió y quien declaró. No convertir la responsabilidad en validación médica, constancia de lectura o prueba de cumplimiento.

## Lecturas y arquitectura

Leer README.md, CLAUDE.md, AGENTS.md aplicables, `docs/cuidador/README.md`, ESTADO, CU-00 y planes efectivos CU-01 a CU-07. Los documentos `*_CONTINUIDAD.md` anteriores son antecedentes, no etapas para repetir. Revisar evidencia y contratos de esas etapas, especialmente CU-05/CU-06 PUBLICACION/PRUEBA_EXTERNA y CU-07 README/CONTRATOS/CORRESPONDENCIA/OPERACION/PUBLICACION. Leer seguridad, privacidad, seguridad clínica y guardrails de IA.

Mantener a mano `el HTML de referencia de la CEO` y `/home/mat/Work/Bata_Gris_resumen.pdf`. Leer bloques completos CSS/HTML/JS pertinentes, incluidas redefiniciones finales, omitiendo imágenes binarias. Recorrer prototipo aislado con datos ficticios y toda red externa bloqueada. No usar su Supabase, Netlify, APIs ni cuentas.

Seguir UI → API → RPC → tablas → políticas, especialmente:

- `lib/care/contracts.ts`, `server.ts`, `request-origin.ts`, `destination.ts`; sesión, login/logout, proxy y administración de vínculos.
- `instructions.ts`, `instruction-server.ts`, `deliveries.ts`, `delivery-server.ts`; protección de original, recibos y versiones.
- `follow-up.ts`, `news.ts`, `summaries.ts`, `summary-presentation.ts`; snapshots, denominadores y declaraciones compartidas.
- `assistance.ts`, `assistance-server.ts`, lectores/coordinador de audio; cualquier nuevo editor debe conservar asistencia revisada y límites.
- `reminders.ts`, `reminder-server.ts`, `reminder-dispatch.ts`; elegibilidad, reserva, reautorización y cancelación efectiva.
- `components/care/`, `app/cuidado/`, `app/api/care/`, rutas médicas de entrega y resúmenes, y migraciones efectivas. `care_generate`, `care_follow_occasions`, `care_schedule_changed`, cierres, declaraciones, helpers `care_delivery_*` y CU-06.

No extender permisos médicos para permitir responsabilidades. El editor médico vigente sigue siendo voice.v1; la consulta se confirma sin necesitar círculo, entrega ni asignación.

## Entorno y pruebas

Revalidar puertos y configuración: app 3125, Supabase API 55321, PostgreSQL 55322; `scripts/serve-care-local.mjs` limpia claves y deshabilita proveedores. No resetear bases. El instalador CU-07 aplica únicamente migraciones nuevas locales y verifica hashes, sin Cloud.

El cierre CU-07 conserva Auth/Postgres reales, 11 grupos de motor, 5 carreras, 23 grupos de regresiones unitarias/SQL/contratos y 7 suites previas de navegador, más recorrido integral nuevo, comparación 320/390/1440 y accesibilidad. [Evidencia](evidence/cu-07/README.md). Los controles públicos de publicación se registran por separado; no prueban usuarios reales ni dispositivos físicos.

Preparar fixtures nuevas cuando una suite revoca sus propias cuentas. No imprimir `/tmp/cu07-fixtures.json` ni otros archivos privados. Inspeccionar scripts antes de ejecutarlos. `--assist-fixture` y `--push-fixture` son dobles locales; no activarlos en producción. `check-care-public.mjs` requiere `CARE_PUBLIC_OUTPUT` dentro de CU-08 para no sobrescribir evidencia anterior.

Probar actores y revocación con el mismo JWT, acceso directo API/RPC/tablas, doble aceptación, relevo frente a declaración/revocación/cambio de fuente, operación perdida tras commit y contexto cambiado con respuestas pendientes. Preservar v1/v2 persistidos antes de CU-08, resultados y organizaciones anteriores. Comparar 320/390/1440, teclado/foco y sondeo de permisos que no borra edición pero oculta datos ante incertidumbre.

Guardar evidencia nueva en `docs/cuidador/evidence/cu-08/`. Ejecutar lint, build/TypeScript, generadores y regresiones pertinentes de CU-01–07, voice.v1, hospitales/agenda si se tocan rutas compartidas. No llamar proveedores pagos ni enviar comunicaciones reales.

## Pendientes que no son CU-08

CU-05 conserva proveedor remoto deshabilitado y aceptación externa de imagen/voz/dispositivos pendiente; las llamadas pagas autorizadas ya se consumieron. CU-06 conserva despacho deshabilitado y recepción física pendiente. La publicación CU-07 no resuelve estos pendientes ni habilita nuevos avisos.

CU-09 de bienestar privado permanece separado del círculo. Quedan fuera canales nuevos, WhatsApp/correos reales, escalamiento automático, interpretación clínica, recomendaciones terapéuticas, reservas de agenda, gastos, comunidad, aplicaciones nativas y resúmenes generativos.

## Pedido listo para una nueva sesión

> Trabajá en `/home/mat/Work/bata-gris`. Implementá exclusivamente CU-08: responsabilidades y relevos entre integrantes autorizados del círculo. Esta sesión autoriza analizar, escribir el plan detallado y después implementarlo y probarlo localmente; no te quedes en una propuesta ni pidas confirmación para decisiones rutinarias del alcance. Revalidá git status, rama, HEAD e instrucciones. Leé `docs/cuidador/CU-08_CONTINUIDAD.md`, ESTADO y sus fuentes obligatorias; contrastá el código, contratos y publicación efectiva de CU-01 a CU-07. Conservá el HTML original como referencia visual e interactiva, con red externa bloqueada y datos ficticios. Antes de escribir implementación, resolvé las decisiones centrales en `docs/cuidador/CU-08_RESPONSABILIDADES_RELEVOS.md` y luego ejecutá el plan en la misma sesión. Si existe contradicción material de producto/permisos/datos que no pueda resolverse con decisiones documentadas, consultala mientras avanzás con trabajo independiente. Preservá acceso administrativo, fuente profesional protegida, organización/ocasiones/resultados compartidos, snapshots v1/v2, consentimiento personal y cancelación efectiva CU-06. No crees permisos o avisos por asignar, no infieras aceptación, lectura ni cumplimiento, y no reescribas historia. No implementes CU-09 ni actives proveedores pendientes. Usá Auth/Postgres locales reales, migraciones aditivas sin reset, pruebas de concurrencia/revocación y evidencia propia CU-08. No hay autorización para Cloud, push/despliegue, cuentas reales, comunicaciones reales ni APIs pagas en esta nueva sesión. Cerrá con ESTADO, evidencia, operación y traspaso siguiente actualizados, separando implementación local, publicación y aceptación externa.
