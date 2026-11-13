# Seguridad y privacidad — consulta por voz

## Piloto con profesionales y familias reales (ADR-034) — 2/11/2026

**Datos reales.** Desde el piloto, las personas invitadas cargan pacientes o personas cuidadas reales en producción. Valen los mismos controles de siempre: RLS por hospital y por círculo, alta solo por invitación, ficha administrativa fuera de los prompts y sin contenido clínico en logs. Política de privacidad pública en `/privacidad` (`app/privacidad/page.tsx`), enlazada desde los dos ingresos y desde la pantalla de consentimiento de Google. Describe solo lo implementado: datos, proveedores, retención, IA y derechos de la Ley 25.326. Si cambia el tratamiento, hay que actualizarla. Lo que todavía no existe: revisión legal de esa política, términos aceptados por las personas, backups automáticos (Supabase Free no los tiene) y la configuración documentada de retención de OpenAI (`store:false` no equivale a retención cero). Al activar una cuenta, la pantalla dice que es una versión de prueba y que lo cargado se guarda en BataGris.

**Contraseña de 8 a 72 caracteres** (`lib/auth/password-policy.ts`), para personal y cuidado. El tope de 72 bytes es de bcrypt. Supabase Auth debe tener `minimum_password_length` ≤ 8 (local: 6).

**Invitación de personal.** Puede crear un centro nuevo junto con la invitación: el centro se inserta después de comprobar que no hay otra invitación pendiente para ese mail, se borra si la invitación falla y queda en `hospital_audit` (`hospital_created`, `origin: invitation`). La matrícula es opcional: si falta, `accept_doctor_invitation` crea la cuenta con matrícula vacía y el layout protegido manda al médico a `/profile` antes de usar la app. «Reenviar» revoca la invitación pendiente y crea otra con los mismos datos; ambas operaciones quedan en `admin_audit_logs`. El enlace se puede compartir por WhatsApp o por el cliente de mail del equipo: el mensaje lleva nombre, enlace y vencimiento, nada clínico.

**Mails (Resend, `labatagris.com`).** Salen al invitar personal, al invitar al cuidado (administración o un integrante del círculo) y al crear una recuperación. `lib/mail/send.ts` llama a la API de Resend sin SDK y nunca corta la operación: si el mail falla, el panel muestra el enlace para compartir. Las plantillas (`lib/mail/templates.ts`) llevan el nombre de quien recibe, quién invita (nombre del integrante o «el equipo de Bata Gris»), el enlace y su vencimiento; nunca el nombre de la persona cuidada ni nada clínico, igual que la página de la invitación antes de entrar (CU-01). Los logs guardan solo el estado HTTP. Los enlaces usan `APP_URL` como origen fijo. Resend procesa nombre y dirección de quien recibe.

**«¿Olvidaste tu contraseña?»** (`/login/recuperar`, pública). La server action genera el token y llama a `self_password_reset` con el service role; la RPC no tiene grant para `anon` ni `authenticated`, porque su resultado dice si el mail tiene cuenta. La respuesta a la persona es siempre la misma. Si el mail es de personal activo de un hospital activo, o de una cuenta de cuidado con acceso, revoca el pendiente anterior y crea la recuperación de siempre (`password_reset_requests` o `care_password_resets`) con `created_by` nulo, auditada como pedida por la propia persona; una recuperación de cuidado en curso no se reemplaza. Límites: 3 pedidos por mail y 500 en total por día, contados en `password_reset_asks`, que guarda el SHA-256 del mail y se purga a los dos días. El consumo del enlace no cambia (reclamo atómico, cuenta activa). Límite conocido: una cuenta de cuidado que todavía no cargó a ninguna persona no tiene acceso vigente (`care_has_access`) y no recibe enlace; tampoco podía consumirlo antes.

**Google, solo para cuentas invitadas.** «Continuar con Google» aparece en los dos ingresos cuando `GOOGLE_AUTH_ENABLED=1`. Usa PKCE: el verificador queda en una cookie del servidor y `/auth/callback` cambia el código por la sesión. Con el alta cerrada, Supabase enlaza la identidad de Google a la cuenta que ya tiene ese mail (Google lo entrega verificado); un mail sin cuenta vuelve a `/login` con «Esa cuenta de Google no tiene invitación» y no se crea ningún usuario. Una cuenta desactivada (ban) no obtiene sesión. Después del intercambio pasa lo mismo que con contraseña: se desvinculan los avisos del navegador y se va al destino de la cuenta. Aceptar una invitación sigue siendo con contraseña. Google recibe solo el pedido de inicio de sesión; la app guarda la identidad enlazada en `auth.identities`.

**Cuenta de cuidado sin ficha.** Administración invita desde `/admin/cuidado` con nombre y mail (`care_account_invitations`, una pendiente por mail, 14 días). No se puede invitar un mail que ya tiene cuenta de cuidado. El enlace es el mismo `/invite/care/<token>` de las invitaciones de círculo: `lib/care/invitations.ts` prueba primero la invitación de círculo y después la de cuenta, y solo pasa a la segunda si la primera no existe. Aceptar exige que el mail de Auth coincida y crea solo `care_profiles`, sin vínculos ni datos de pacientes; la persona carga después a quien cuida como círculo personal (ADR-031). Las cuatro RPC (`care_account_invite`, `_invitation_info`, `_accept`, `_revoke`) son solo para `service_role` y las de administración vuelven a comprobar `admin_users`. Invitar, aceptar y revocar quedan en `care_access_audit`.

## Registro de fallas al elegir el panel después de ingresar

`[ingreso]` y `[proxy] no se pudo elegir el panel` registran solo el estado HTTP, el código y hasta 160 caracteres del mensaje de PostgREST de cada consulta que falló. No registran mail, identificador, nombre ni contenido de la cuenta (`scripts/check-ingreso-destino.mjs`).

## CU-16 · gastos y turnos por voz (ADR-039) — implementación local

- **Base:** la misma ruta y las mismas tablas de la asistencia de CU-05, con `context.form` `expense` o `appointment`.
- **Audio y resultados:** el audio se descarta y el resultado temporal vence a los 30 minutos.
- **Registros y almacenamiento:** los registros no llevan cuerpos, transcripciones ni respuestas del proveedor (lo controla `check-care-assistance-edges.mjs`), y el navegador no guarda nada.
- **Guardado:** lo confirmado va por la API de ítems del círculo, con los mismos permisos que la carga manual.
- **Política:** `/privacidad` (5/11/2026) declara el dictado de gastos y turnos.

## CU-15 · check-in semanal y enfermedades crónicas (ADR-038) — implementación local

**Check-in semanal.** `care_weekly_checkins` es privada de la cuenta, como la escala de sobrecarga:
- RLS activo, sin grants para ningún rol (tampoco `service_role`), y acceso solo por `care_weekly_list`, `care_weekly_write` y `care_weekly_delete_all` con la guarda de CU-09;
- guardar exige consentimiento;
- el servidor calcula el puntaje y la semana;
- la respuesta es privada y sin caché, y nada va a los registros;
- «Borrar mi historial» borra las filas.

La zona sale de la confirmada en Bienestar o, si no hay, de la del dispositivo validada contra `pg_timezone_names`.

**Enfermedades crónicas.** Siguen en el perfil privado de la cuenta, pero solo con `saludConsentimiento`. Retirarlo borra la lista y el texto de «otra». No hay informes a empresas; si se agregan, no pueden incluir este dato.

**Lo del día (CU-14).** El inicio y «Tu día de hoy» leen las mismas APIs de cada pantalla, sin guardar nada en el navegador. Las lecturas tienen un tiempo límite de 15 s.

## CU-11 · personas cargadas por la familia — publicado el 26/10/2026

**Círculos personales ([ADR-031](DECISIONS.md)).** `care_personal_create` exige sesión, cuenta habilitada y perfil de cuidado. Deriva el creador de `auth.uid()` y no acepta rol, paciente, hospital ni campos extra. Es idempotente por operación y admite hasta 10 personas creadas por cuenta. El círculo nace con una invitación ya aceptada para quien la carga (rol cuidador/a, referencia sin datos personales y token aleatorio inutilizable) y queda auditado en `care_access_audit`. `care_circle_people` tiene RLS y no tiene grants para ningún rol. La corrigen solo integrantes activos, con versión esperada (`care_personal_update`); un círculo de hospital no se edita por esta vía. Las demás comprobaciones de acceso aceptan «hospital activo o círculo personal» y no cambian para los círculos de hospital. Un círculo personal no recibe entregas ni publica resúmenes al hospital. Administración no lo ve en su panel. Los diagnósticos los declara la familia: son texto de la persona, no datos clínicos de una ficha, y no van a la IA.

**Enfermedades propias.** Lo que se escribe o dicta en «otra» queda en el perfil privado de la cuenta, como el resto de «Tu salud». El dictado lo hace el teclado del teléfono: la app no graba ni envía audio de Bienestar.

## CU-10 · feedback de la CEO — publicado el 26/10/2026

**Invitaciones desde el círculo ([ADR-029](DECISIONS.md)).** Un integrante activo invita a un familiar como cuidador/a de su mismo círculo. La RPC deriva actor, rol, autorización y referencia de la sesión y del servidor; el comando no admite rol ni campos extra. El token crudo se muestra una vez y nunca se guarda ni se registra; en la base queda su SHA-256, como en CU-01. La lista que ven los integrantes trae el mail enmascarado y nunca las invitaciones de administración. Límites contra abuso: 10 pendientes por círculo y 20 invitaciones por cuenta en 24 h. Revocan quien invitó o la persona cuidada; administración puede revocar todo. Auditoría en `care_access_audit` (`member_invite`, `member_revoke_invitation`, `member_leave`). La baja propia se aplica con el mismo JWT y no transfiere ni borra historia.

**Escala de sobrecarga ([ADR-030](DECISIONS.md)).** `care_burden_assessments` es privada de la cuenta: RLS, sin grants para ningún rol (tampoco `service_role`) y solo RPC con la guarda de CU-09. Guardar exige consentimiento explícito. «Borrar mi historial» borra las filas de la base activa y el borrador; no se promete purga inmediata de backups. El borrador y la preferencia de recordatorio viven en el perfil personal privado, nunca en el navegador. No hay analítica, IA ni envío a terceros de las respuestas. El cifrado en reposo es el del disco de Supabase; no hay cifrado de extremo a extremo y un operador privilegiado puede tener acceso técnico.

**Perfil personal.** Ciudad, alias de la persona cuidada y contactos para compartir gastos quedan en el perfil privado de la cuenta. El alias no cambia la ficha del hospital ni lo ven otros integrantes. Los teléfonos de contactos solo se usan para abrir WhatsApp en el dispositivo; Bata Gris no envía mensajes. Detalle en [CU-10](cuidador/CU-10_FEEDBACK_CEO.md).

## Bienestar personal CU-09 — implementación local, sin publicación

[CU-09](cuidador/CU-09_BIENESTAR_PRIVADO.md) agrega un dominio de cuenta: notas y check-ins pertenecen exclusivamente a `auth.uid()` con perfil de cuidado existente y cuenta habilitada. No dependen de paciente, círculo, hospital, membresía ni rol profesional; se conservan al perder el último vínculo. Médico/admin con perfil propio solo consulta lo suyo. No se crean perfiles ni vínculos automáticamente. Ban global bloquea toda RPC/recibo con el mismo JWT y después de esperar bloqueos; rehabilitación no restaura contenido eliminado ni permisos de pacientes.

Cinco tablas privadas con RLS y grants directos revocados; API con sesión ordinaria, cinco RPC acotadas, contratos estrictos, control de versión e idempotencia HMAC sin guardar el comando. Lecturas de contenido, metadata, historia, listados y recibos siempre por actor. UUID ajeno e inexistente no se distinguen. Ninguna señal de actividad privada en directorios, perfiles administrativos, resúmenes v1/v2, documentos/PDF médicos, `voice.v1`, avisos o jobs compartidos. [Contratos y aislamiento](cuidador/evidence/cu-09/CONTRATOS.md).

Corrección reemplaza contenido, sin versiones anteriores recuperables. Eliminar borra contenido/día/zona en base activa y conserva únicamente tombstone y metadata técnica propia para impedir resurrección por replay. Recibos sin texto; no archivos, índices de búsqueda, trabajos o exportación privada. Historia técnica consultable mientras el registro está vigente; después de eliminar queda el recibo propio y estado eliminado, sin detalle recuperable. Contenido vigente hasta eliminación; metadata terminal durante la vida de la cuenta. No se promete purga inmediata de backups/WAL ni cifrado de extremo a extremo: un operador privilegiado puede tener acceso técnico. [Retención/restauración](cuidador/evidence/cu-09/OPERACION.md).

Borradores solo en memoria, peticiones cancelables, respuesta privada/no-store incluso errores/proxy. Cambio de cuenta/logout descarta contenido; ocultación/permiso incierto detiene audio y oculta hasta revalidar. Sin localStorage/sessionStorage/IndexedDB/cache/SW de bienestar. Lectura explícita con voz española declarada local; no autoplay. Sin contexto privado de dictado, no se monta micrófono/asistencia por círculo ni fallback remoto. Proveedores existentes siguen deshabilitados.

## Recordatorios CU-06 — implementación local, canal externo pendiente

Suscripción personal voluntaria, cuenta/paciente/organización/dispositivo separados del permiso del SO. Web Push solo genérico: versión, IDs opacos de aviso/dispositivo, vencimiento e idioma; ningún nombre, pauta, medicamento, nota, foto, token o documento. Los servicios push observan metadatos de red y manejan payload cifrado. Endpoints/keys son capacidades secretas: validación HTTPS/allowlist sin redirecciones, punto ECDH válido, cookie aleatoria HttpOnly y exclusividad transaccional impiden reutilizar asociaciones registradas de otros navegadores/cuentas. No fingerprinting. La posesión técnica de una suscripción no acredita identidad física; abrir siempre exige sesión y autorización.

Tablas/RPC/cola y secreto de worker propios, sin heredar permisos médicos. RLS y grants mínimos; no listados de otros integrantes ni supervisión familiar. Worker admite únicamente `{}` autenticado; revalida membresía exacta, cuenta/hospital, preferencia/dispositivo y ocasión inmediatamente antes de autorizar un envío durable. Una revocación previa lo bloquea; la posterior puede encontrar un aviso en tránsito. HTTP 201 no significa presentación o lectura. Recibos, intentos y cancelaciones no cambian la salud.

SW `/care-sw.js` sin fetch/cache/offline: IndexedDB solo ID opaco de dispositivo. Cookie técnica solo secreto aleatorio de instalación; suscripción nativa gestionada por navegador. Logout explícito desactiva esta instalación local y remota, preserva otros dispositivos y comunica falta de confirmación si la red/servicio falla. Cambio de cuenta no transfiere preferencias; volver a vincular exige revisión. Sesión expirada o pestaña cerrada no equivalen a logout; abrir contenido sigue requiriendo ingreso. Retorno permitido únicamente `/cuidado/avisos/<uuid>` además de invitaciones existentes.

Claves de suscripciones eliminadas al invalidar/desvincular, nombre sustituido a 30 días, metadatos terminales/intentado/eventos/recibos/revisiones 90 días con limpieza acotada; sin promesa de purga instantánea de backups o mensajes externos. [Contratos](cuidador/evidence/cu-06/CONTRATOS.md), [retención y operación](cuidador/evidence/cu-06/OPERACION.md), [evidencia local y prueba externa pendiente](cuidador/evidence/cu-06/README.md). No se habilitó un proveedor remoto ni se usó información real en esta entrega.


## Avisos de la cuenta (C2b, ADR-041)

**Qué viaja.** El aviso de la mañana y el recordatorio del check-in usan el mismo canal, dispositivos, cookie técnica y service worker de CU-06. El payload cifrado `v: 2` lleva:
- versión, IDs opacos de aviso y dispositivo, vencimiento e idioma;
- el tipo (`dia` o `semana`);
- solo en el aviso de la mañana, un número del 1 al 99.

En la pantalla bloqueada se ve «Tenés N cosas para hoy.» o la invitación al check-in: sin nombres, personas, remedios, trámites ni turnos. El número es la única excepción al texto genérico de CU-06.

**Cómo se calcula.** Lo hace el worker al enviar, con datos que la autorización (`service_role`) le devuelve y que no se guardan ni se registran:
- los turnos y trámites de los círculos con membresía vigente;
- las ocasiones del día.

**Base y permisos:**
- Las preferencias y trabajos (`care_notice_*`) son por cuenta, con RLS y sin permisos directos. La app solo lee y escribe lo propio con `care_notice_read` y `care_notice_command`.
- Antes de cada envío, la autorización vuelve a comprobar:
  - cuenta vigente con perfil de cuidado y pausa;
  - versión de la preferencia y dispositivo vinculado y elegido;
  - vencimiento y cuota de 6 por dispositivo cada 24 h;
  - para el check-in, que no esté hecho.
- La retención es de 90 días para los trabajos terminados, como CU-06.

**Volver después del ingreso.** Además de `/cuidado/avisos/<uuid>`, se aceptan exactamente `/cuidado/hoy` y `/cuidado/bienestar/semana`.

## Asistencia de cuidado CU-05 — código publicado, proveedor remoto deshabilitado

Contrato separado `care-assist.v1`. No habilita acceso a consultas `voice.v1`. Cada petición lleva sesión, círculo autorizado, operación y contexto de formulario/borrador/campo. Actor real del servidor; mismo origen, límites de cuerpo y respuesta privada no-store. Dos RPC privilegiadas acotadas reservan/finalizan trabajos, revalidando cuenta/hospital/membresía y lease. Lectura/incorporación usan sesión ordinaria. No endpoint privilegiado general, no cola médica, no acceso administrativo o médico implícito a borradores/originales.

Originales de foto/audio solo en memoria/tránsito de asistencia. Resultados temporales privados del autor vencen en 30 min; cron cada minuto elimina JSON vencido o revocado, y una cancelación confirmada lo elimina inmediatamente. Si la cancelación no llega al servidor, el cliente descarta el contexto y el plazo máximo sigue vigente; no se promete deshacer un procesamiento ya enviado. Vencimiento de acceso y limpieza física son distintos. Borradores no aparecen en tratamiento, diario ni resumen antes de confirmar. Procedencia seleccionada y corrección se guardan atómicamente con CU-02/CU-03/CU-04; son inmutables y solo accesibles al círculo. La proyección médica CU-04 no recibe originales ni metadatos de asistencia. Reautorización no revive trabajos de la membresía anterior.

Una foto puede conservarse expresamente como respaldo CU-02 de un elemento, con sus bytes, permisos e historia originales. PDF continúa como respaldo sin extracción. No se implementó purga global de adjuntos, ni se promete borrado instantáneo de backups/WAL. Nada de salud en localStorage/sessionStorage/IndexedDB/caché offline, ninguna cola persistente de audio; object URLs, pistas y síntesis se cancelan al abandonar el contexto. Sondeo exitoso preserva formularios, permiso incierto bloquea contenido y detiene audio. Auditoría técnica sin archivos, salud, transcripciones ni cuerpos del proveedor.

OpenAI se activa solo mediante `CARE_ASSIST_ENABLED` y clave dedicada `CARE_OPENAI_API_KEY`; no hereda la clave clínica. Procesa únicamente la entrada elegida, que puede contener identificadores. `store:false` no significa retención cero ni anonimización. Tratamiento, fuentes oficiales, cuotas y validación externa pendiente en [PROVEEDORES.md](cuidador/evidence/cu-05/PROVEEDORES.md). Voz de salida solo con voz española que el navegador declara local, sin promesa de funcionamiento offline universal ni fallback remoto silencioso. Preferencia es-AR/es-MX/es-ES aislada por cuenta en servidor; no es país del paciente ni zona de pauta.

Las suites locales no consumen API paga y usan exclusivamente fixtures. Las tandas externas posteriores fueron autorizadas por separado: cuatro llamadas y una comprobación adicional de foto, con imágenes/audio ficticios, sin datos reales; [hallazgos y límites](cuidador/evidence/cu-05/PRUEBA_EXTERNA.md). Ambos cupos están agotados. El runner normal vacía claves; el doble se habilita explícitamente, bloquea red externa y se identifica en UI. Su éxito no valida proveedor, micrófono físico ni reproducción audible. [Contratos y evidencia CU-05](cuidador/evidence/cu-05/README.md). [Publicación autorizada](cuidador/evidence/cu-05/PUBLICACION.md): migraciones Cloud, cron, permisos y preservación de datos verificados, sin habilitar el proveedor ni usar cuentas reales.

## Consulta médica vigente y antecedentes históricos

El contrato vigente `voice.v1` reemplaza las reglas anteriores sobre no persistir audio/transcripción y revisión por etapas. El archivo histórico de abajo documenta decisiones previas; no configura el flujo activo.

- API clínica bajo sesión, RLS y médico activo. El cliente no elige `doctor_id`. Consultas, pacientes e historial se aíslan por profesional.
- Audio en bucket privado, WAV acotados; reserva y confirmación idempotentes. Hash y formato verificados antes de transcribir. Sin URLs públicas ni enlaces firmados de larga duración.
- Audio y transcripción vencen al confirmar o 24 h desde el inicio de grabación. RLS bloquea audio vencido; cron limpia transcripciones cada minuto independientemente del proveedor. La eliminación física de Storage se reintenta mediante el worker. Una interrupción del worker retrasa la eliminación física, no extiende el acceso del médico.
- Borrador clínico durable y versiones confirmadas separadas. Las transcripciones no se copian a recibos de operaciones, trabajos completados, PDF ni logs. La auditoría conserva solo acción/versión/identificadores.
- Excepción explícita de service role: worker clínico privado, autenticado con secreto propio, consume exclusivamente trabajos de la cola. No acepta texto clínico ni IDs de trabajos del solicitante. Las rutas web clínicas siguen sin service role.
- OpenAI recibe el audio/relato clínico, edad y documentos históricos pertinentes. No se agregan nombre, documento, contacto o cobertura desde la ficha; el audio o las notas pueden contener información identificable pronunciada/escrita. `store:false` en Responses no equivale a retención cero del proveedor.
- Búsqueda médica limitada a dominios oficiales; prompt restringe consultas a términos clínicos genéricos. No afirmar que este guardrail garantiza anonimización del relato.
- Configuración del worker inaccesible a roles de aplicación, claves fuera del repositorio y del navegador. Las cuentas desactivadas no crean ni leen consultas.
- El reset local elimina fixtures y conserva cuentas. Una operación remota exige alcance explícito: el despliegue autorizado del 29 de septiembre de 2026 conservó Auth, profesionales, configuración y pacientes seleccionados, y reemplazó únicamente los datos ficticios acordados. Ver [evidencia cloud](ux/evidence/cloud-voice/README.md). No hay reset remoto automático.

Contrato operativo: [VOICE_CONSULTATION.md](ux/VOICE_CONSULTATION.md). Evidencia y límites: [voice](ux/evidence/voice/README.md).

## Cuidado vigente: CU-01 / CU-02

CU-01 administra vínculos a fichas existentes. CU-02 agrega contenido manual compartido del círculo, separado de consultas, audio, revisiones clínicas y PDF médicos. Está publicado, con recorrido integral local y esquema/permisos verificados en Supabase Cloud; [plan y estado](cuidador/CU-02_INDICACIONES.md).

- Cada lectura, escritura y descarga requiere cuenta Auth habilitada, perfil de cuidado, membresía activa y hospital activo. El rol médico, administrativo o de secretaría no da acceso por sí solo. Círculo/paciente/hospital no son reasignables desde el navegador.
- API con sesión ordinaria, RLS y RPC acotadas; sin service role para contenido CU-02. Versiones inmutables conservan transcripción, fuente, nota y autoría bajo los mismos permisos. Cuenta/revisor/fechas técnicas salen del servidor. Recibos y auditoría solo contienen identificadores, acción, versión y huellas, sin texto clínico ni nombres de archivos.
- Bucket privado de respaldos JPEG/PNG/PDF hasta 3 MiB, validación real de bytes y descarga autenticada autorizada en cada petición. No se conceden URLs públicas/firmadas, listado ni sobrescritura. Revocación con el mismo JWT bloquea nuevas descargas; no retira copias ya descargadas.
- Subida en reserva de 24 h, incorporación idempotente a un registro concreto y conservación de archivos históricos. Pendientes vencidos inaccesibles; limpieza física oportunista mediante Storage con un miembro autorizado. Si el círculo no vuelve a tener miembros activos, puede conservar bytes inaccesibles; no hay worker privilegiado de purga global en CU-02.
- Respuestas privadas sin caché, borradores solo en memoria de la pestaña; sin datos de salud en localStorage, sessionStorage, IndexedDB ni cola offline. Ante permiso incierto se oculta/bloquea; revocación, cuenta distinta o cambio de paciente retiran el contexto. Un sondeo exitoso conserva formulario y foco.

No se amplían permisos médicos ni se envían estos datos a IA, OCR o mensajería. La revisión familiar no es validación clínica. [Pruebas, inyección controlada y límites](cuidador/evidence/cu-02/README.md).

## Archivo histórico

# Seguridad y privacidad

## Borrador y firma de registro único (ADR-024, 2026-09-28)

`record.v1` agrega persistencia clínica del borrador, decisiones y fuentes en tablas con RLS, y versiones de entrada/salida IA. Solo la firma proyecta el documento confirmado a lectores históricos. No se persisten audio ni transcripción: es una política de minimización del producto, no una afirmación de prohibición legal general. Retención de borradores del prototipo: siete días desde edición guardada, máximo treinta desde inicio de ciclo, con purga automática y ocultamiento por RLS; finales sin vencimiento. La firma conserva identidad y profesional del momento, aunque después cambie la ficha. No hay contenido clínico en caché del navegador ni logs. El proveedor recibe documento y fuentes seleccionadas, más edad derivada con procedencia; nunca se adjunta automáticamente la ficha administrativa. [Contratos, atestación, despliegue y límites](ux/SINGLE_RECORD.md).

## Datos sensibles procesados

- **Datos de salud** (categoría especialmente protegida — Ley 25.326, Argentina): síntomas, antecedentes, alergias, medicación, diagnósticos sugeridos, **resumen clínico** de la consulta (`clinical_summary`). **La transcripción literal NO se persiste** desde la Sesión 8 (minimización legal, [ADR-017](./DECISIONS.md)): existe solo como dato efímero durante el flujo.
- **PII del paciente**: ficha administrativa (nombre, apellido, DNI, fecha de nacimiento, edad, género, nacionalidad, domicilio, localidad, país, código postal, teléfono, email, cobertura, estudios complementarios — ver [DATA_MODEL.md](./DATA_MODEL.md)). **Cambio de decisión (Sesión 12)**: hasta la Sesión 11 el MVP minimizaba PII y no modelaba domicilio/teléfono/email; desde la Sesión 12 se agrega esa ficha por requerimiento de gestión clínica, pero sigue **protegida por RLS por médico** y **NUNCA** se envía a OpenAI, no aparece en prompts clínicos, no se loguea ni viaja a audit logs, y **no forma parte del análisis clínico de IA** (los endpoints `/api/clinical-summary` y `/api/clinical-analysis` no leen la tabla `patients`).
- **PII del médico**: nombre, matrícula, email.
- **Audio de la consulta** (voz = dato biométrico potencial): tránsito solamente, no se persiste.
- **Informe PDF** (Sesión 10): contiene PHI/PII (paciente, médico, resumen y secciones validadas). Se genera **on-demand** del lado servidor y **no se persiste** (ni en disco ni en Supabase); su contenido está protegido por sesión/RLS durante la generación y nunca se loguea. El audit log solo registra el **evento** de descarga, sin contenido clínico. Desde la Sesión 13 el PDF incluye una sección de **seguimiento clínico** (próxima consulta + interconsulta) si hay datos, con las mismas reglas (no se persiste, no se loguea).
- **Seguimiento clínico** (Sesión 13): la próxima consulta (`follow_up_*`) y la interconsulta (`interconsultation_*`) viven en `consultations` (protegidas por RLS). La interconsulta se **sugiere** orientativamente por el score de triage IA, pero la **decisión final es del médico** y no la toma la IA. **No se envía información nueva a OpenAI** (el seguimiento no entra a ningún prompt). El audit `clinical_followup_updated` registra solo flags/metadatos (decisión, score, umbral, presencia de fecha/notas/especialidad), **nunca** el texto de notas ni la especialidad. `ai_output` permanece inmutable: la sugerencia se persiste en columnas separadas.
- **Feedback IA — comentario libre** (Sesión 18): `consultations.ai_feedback_comment` es texto libre que el médico escribe al calificar el análisis IA como útil/no útil. **Se trata como si pudiera contener texto clínico** (el médico podría, sin darse cuenta, citar algo del caso al justificar su rating): protegido por RLS igual que el resto de la consulta, pero **prohibido explícitamente** en tres lugares — nunca viaja a OpenAI (no participa de ningún prompt), nunca se loguea ni entra a `audit_logs` (que solo registra `{rating, hasComment}`), y nunca se lee desde el analytics admin (`lib/admin/usage-analytics.ts` lee únicamente la columna `ai_feedback_rating`; `ai_feedback_comment` no forma parte de ningún `select`). El rating (`useful`/`not_useful`) sí es una métrica de producto agregable y admin puede ver sus conteos.

## Riesgos principales

| Riesgo | Estado en el prototipo actual | Objetivo |
|---|---|---|
| Acceso sin autenticación a datos clínicos | 🔴 Real: Firestore client-side sin auth ni reglas | Supabase Auth + RLS en todas las tablas |
| PHI en logs | 🔴 Existían logs de transcripción/datos estructurados en consola (corregidos los triviales; auditar resto) | Política: cero PHI en logs |
| API keys expuestas | 🟡 Se logueaba prefijo de `OPENAI_API_KEY` (corregido) | Secretos solo server-side, nunca logueados |
| Datos entre médicos | 🔴 Sin ownership: todo es de todos | RLS: `doctor_id = auth.uid()` |
| Audio almacenado sin política | 🟡 Hoy no se almacena (correcto, mantener) | Política explícita (abajo) |

## Autenticación y autorización

- **Auth**: Supabase Auth (email/password en MVP). Sin auth no se accede a ninguna ruta de datos.
- **RLS**: activada en todas las tablas; políticas en [DATA_MODEL.md](./DATA_MODEL.md). El aislamiento por médico lo garantiza la base, no el código de aplicación.
- **Acceso por médico/organización**: en MVP el ownership es por médico individual; `organization_id` queda preparado para el futuro.
- Los route handlers derivan la identidad **del token de sesión**, jamás de un `doctorId` enviado por el cliente.

### Signup cerrado + invitaciones admin (2026-06-16)

El **alta pública está deshabilitada**. Un médico solo obtiene cuenta por invitación:

- **Sin registro abierto**: `/login` no ofrece crear cuenta; no existe la server action `signUp`; Supabase Auth tiene `enable_signup = false` (local en `supabase/config.toml`; en cloud, configurarlo en el dashboard — ver [DEPLOYMENT.md](./DEPLOYMENT.md)).
- **Panel `/admin`** (solo admins): el guard `requireAdmin()` (`lib/admin/auth.ts`) decide con **anon key + sesión + RLS** (un usuario solo lee su propia fila de `admin_users`), nunca con service role. Si no es admin → `notFound()` (404), para no revelar el panel.
- **Invitaciones de un solo uso**: el admin crea una invitación (email/nombre/matrícula, expiración default 14 días). Se genera un token crudo (`randomBytes(32).base64url`) y en la base se guarda **solo su SHA-256** (`token_hash`); el token crudo se muestra **una sola vez** en el resultado de la action (no en la URL ni en logs). El médico abre `/invite/<token>`, ve sus datos y define contraseña (8 a 72 caracteres desde ADR-034). Al aceptar se crea el usuario en Supabase Auth (ya confirmado, sin SMTP) y, vía la RPC transaccional `accept_doctor_invitation` (SECURITY DEFINER, `for update`), se hace el upsert en `doctors`, se marca la invitación `accepted` y se escribe el audit log. Token vencido/revocado/usado/inválido ⇒ **error genérico**.
- **Service role acotado**: `SUPABASE_SERVICE_ROLE_KEY` ahora **sí se usa**, pero **únicamente** para user-management vía `lib/supabase/admin.ts` (`import "server-only"`): aceptación de invitaciones y lecturas/escrituras del panel `/admin` detrás de `requireAdmin()`. **Jamás** en route handlers clínicos (`/api/clinical-analysis`, `/api/transcriptions`, `/api/consultations`), que siguen con anon key + sesión + RLS.
- **Auditoría admin sin PHI**: `admin_audit_logs` registra `doctor_invitation_created|revoked|accepted` con ids opacos; no guarda tokens, contraseñas ni email.
- **`/profile` endurecido**: solo actualiza un perfil existente. Un usuario autenticado sin fila en `doctors` (y que no sea admin) no puede crearse un perfil médico.
- **Errores fuera de la dirección (rework L1)**: el ingreso profesional y el perfil devuelven sus errores en el estado del formulario; ni el email ni el mensaje pasan por la URL. El mensaje de ingreso sigue siendo único y no revela si la cuenta existe. El ingreso del portal de cuidado conserva su redirección con error hasta L6. «Volver» desde la consulta solo acepta rutas internas conocidas (`lib/ui-back.ts`).

### Gestión de cuentas de médicos desde `/admin` (Sesión 17)

`/admin` suma acciones sobre el ciclo de vida de la cuenta, cada una re-verificando admin server-side (`getCurrentUser()` + `isCurrentUserAdmin()`, defensa en profundidad sobre el `requireAdmin()` de la page) con service role acotado (`lib/admin/doctors.ts`, `lib/admin/password-resets.ts`):

- **Baja lógica, nunca borrado**: "Desactivar cuenta" setea `doctors.deactivated_at` (nunca se borra la fila ni datos clínicos asociados) y aplica un **ban** de Supabase Auth (`ban_duration` ≈100 años, reversible) que bloquea logins nuevos e invalida refresh tokens. Como defensa en profundidad, el layout protegido (`app/(protected)/layout.tsx`) también chequea `deactivated_at` en cada request: una sesión **ya abierta** de un médico recién desactivado ve la pantalla "Cuenta desactivada" (con logout) en cuanto navega. **Residual conocido**: las llamadas directas a `/api/*` con un access token aún vigente siguen funcionando hasta que el token expira (el ban impide renovarlo); el chequeo de `deactivated_at` cubre las navegaciones de página. Deuda aceptada del MVP: agregar el chequeo a los route handlers si se necesita corte inmediato. "Reactivar cuenta" limpia el flag y levanta el ban (`ban_duration: "none"`); ambas operaciones son transaccionales a nivel aplicación: si el paso de Auth falla, se revierte el flag en DB para no quedar inconsistentes. Al desactivar se revocan además los resets `pending` del médico.
- **Reset de contraseña por link de un solo uso**: el admin genera un link (`createPasswordReset`); en `password_reset_requests` **solo se guarda el SHA-256** del token (`token_hash`), nunca el token crudo — el crudo se muestra **una sola vez** en la UI del admin, igual que las invitaciones. Un índice único parcial garantiza a lo sumo un reset `pending` por médico (segundo intento ⇒ error "Ya existe un reset pendiente"). El médico abre `/reset-password/<token>` (**ruta pública**, sin sesión) y define contraseña nueva (8 a 72 caracteres); el consumo hace un **claim atómico** (`pending` + vigente → `used`, evita doble uso concurrente) y revalida que el médico siga activo antes de cambiar la contraseña vía Supabase Auth Admin. Token inválido/vencido/usado/revocado/de un médico desactivado ⇒ **siempre el mismo error genérico** ("Enlace no disponible"), sin distinguir el motivo. Un médico **desactivado** no puede recibir ni consumir un reset (`createPasswordReset` rechaza con "reactivá antes de resetear"; la UI deshabilita el botón).
- **Edición de perfil**: el admin puede editar nombre y matrícula de un médico (`updateDoctorProfile`); el **email de login no se toca** desde este flujo.
- **RLS de `password_reset_requests`**: SELECT/INSERT/UPDATE exigen `is_app_admin()` (decidido con anon key + sesión, igual que el resto del panel — nunca con service role); sin policy de DELETE. El flujo público de consumo no pasa por estas policies: resuelve el token con service role (`lib/admin/password-resets.ts`), igual que `accept_doctor_invitation`.
- **Auditoría sin PHI**: `admin_audit_logs` amplía su dominio con `password_reset_created`, `password_reset_used` (actor = el propio médico, igual que `doctor_invitation_accepted`), `password_reset_revoked`, `doctor_deactivated`, `doctor_reactivated`, `doctor_updated`. Solo ids opacos y el tipo de acción; nunca contraseñas, tokens ni PHI.

### Feedback del médico sobre el análisis IA (Sesión 18)

`PATCH /api/consultations/[id]/ai-feedback` (sesión + RLS, sin service role, como el resto de las rutas clínicas) guarda un rating (`useful`/`not_useful`) y un comentario opcional sobre el análisis IA ya generado. Reglas de minimización, las tres explícitas y verificadas por separado:

- **Nunca a OpenAI**: el feedback no participa de ningún prompt (no hay reanálisis ni ajuste automático a partir de él); es un dato de producto que el médico deja para uso humano futuro, no un input de IA.
- **Nunca a logs/audit con contenido**: el audit `ai_feedback_submitted` y el evento de uso `ai_feedback_submitted` (`consultation_usage_events`) registran solo `{status, rating, hasComment}` — nunca el texto del comentario. Verificado en la Sesión 18: dos envíos con y sin comentario producen `after`/`metadata` idénticos en shape, sin el texto.
- **Nunca al analytics admin**: `lib/admin/usage-analytics.ts` lee `consultations.ai_feedback_rating` (para los conteos "Feedback IA" en `/admin`) pero **no** `ai_feedback_comment` — ni en el `select` de Supabase ni en ningún tipo intermedio. Solo el rating agregado es visible para el admin.

El endpoint solo opera sobre consultas `ai_generated`/`validated` (409 en otros estados) y es editable (reenviar pisa rating/comentario/fecha); no modifica `ai_output` (columnas separadas, igual criterio que el seguimiento clínico de la Sesión 13).

#### Bootstrap del primer admin

No hay UI para administrar admins. Para el primer admin:

- **Opción A (preferida en cloud)**: insertar manualmente su `auth.users.id` en `admin_users`:
  ```sql
  insert into admin_users (user_id, email)
  values ('<auth-users-uuid>', '<email>');
  ```
- **Opción B (local/demo, temporal)**: setear `BATAGRIS_ADMIN_EMAILS` (coma-separado) en el entorno server. Los emails de esa lista se tratan como admin del panel sin fila en `admin_users`. Es bootstrap temporal; nunca exponerla con prefijo `NEXT_PUBLIC_`.

## Secretos y variables de entorno

```env
NEXT_PUBLIC_SUPABASE_URL=        # pública, ok en cliente
NEXT_PUBLIC_SUPABASE_ANON_KEY=   # pública, protegida por RLS
SUPABASE_SERVICE_ROLE_KEY=       # ⚠️ SOLO server-side. Bypasea RLS. Nunca NEXT_PUBLIC_.
OPENAI_API_KEY=                  # solo server-side (route handlers)
BATAGRIS_ADMIN_EMAILS=          # opcional, solo server-side, bootstrap de admin (local/demo)
```

Reglas:

- **No exponer API keys**: nada sensible con prefijo `NEXT_PUBLIC_`.
- **No usar service role en cliente** ni en código importable desde cliente. Su uso server-side requiere justificación explícita; el camino por defecto es cliente con sesión + RLS. Uso justificado actual: `lib/supabase/admin.ts` (`import "server-only"`) para user-management/invitaciones, **nunca** en route handlers clínicos. La decisión de "quién es admin" no usa service role.
- `.env*` está en `.gitignore`; existe `.env.example` sin valores. Nunca commitear claves reales.
- Rotar cualquier clave que haya tocado un log o un commit.

## Logs

- **No loggear PHI**: ni transcripciones, ni el resumen clínico, ni datos clínicos, ni nombres/DNI, ni prompts con contenido del paciente. Ni en server, ni en `console.log` del browser. Tampoco en audit logs (que registran solo transición de estado + flags, p. ej. `clinicalSummaryPresent`).
- Loggear: IDs opacos, estados, duraciones, códigos de error, versión de prompt/modelo.
- Mensajes de error al cliente: genéricos, sin contenido clínico ni stack traces.
- **Métricas de uso** (Sesión 14): `recordUsageEvent` loguea solo el código de error y el `eventType`, nunca el payload; si la metadata no pasa el schema permitido, se descarta entera (no se filtra una clave inesperada) y se registra el evento sin metadata.

## Minimización de audio y transcripción — política

> **Por defecto, no almacenar audio ni transcripción literal.**
>
> - **Audio**: viaja browser → route handler → OpenAI y se descarta. No se persiste (ADR-007).
> - **Transcripción literal**: desde la Sesión 8 ([ADR-017](./DECISIONS.md)) **tampoco se persiste**. Existe solo como dato efímero (audio → texto temporal en el cliente → resumen clínico → descarte). Lo que se guarda es el **resumen clínico** (`clinical_summary`), una síntesis NO literal validada por el médico, más los metadatos (timestamp, modelo, versión de prompt). El endpoint `POST /api/clinical-summary` ayuda a redactar el resumen con IA pero **no persiste la transcripción ni el resumen**.
>
> Si en el futuro se decide almacenar audio o transcripción literal (p.ej. para auditoría o mejora de calidad), debe ser una **decisión explícita y documentada** (ADR), con: consentimiento informado específico, cifrado at-rest, política de retención y borrado, y acceso restringido.

### Tabla de datos sensibles (resumen)

| Dato | Tratamiento |
|---|---|
| **Audio** | Tránsito, no persistido |
| **Transcripción literal** | Tránsito/efímera, **no persistida** (solo estado del cliente durante el flujo) |
| **Resumen clínico** | Persistido (`clinical_summary`), dato de salud, protegido por RLS, nunca en logs |
| **Informe PDF** | Generado on-demand server-side, **no persistido**; PHI/PII protegida por sesión/RLS durante la generación, nunca logueada |
| **Métricas de uso** | Solo metadata técnica/estados (sin contenido clínico ni PII); `consultations` timing + `consultation_usage_events`, ambas protegidas por RLS por médico |
| **Preferencias de dashboard** | Solo claves de visualización (`doctor_dashboard_preferences.enabled_metrics`, jsonb array, dominio cerrado); sin datos clínicos ni PII; RLS por médico, sin DELETE |
| **Distribuciones género/edad (dashboard médico)** | Solo agregados por bucket de pacientes propios (RLS), leyendo únicamente `gender`/`birth_date`/`age`; nunca pacientes individuales ni nombre/DNI/contacto |

## Métricas de uso — política de privacidad (Sesión 14)

> **Las métricas son agregadas y NO clínicas.** Sirven para medir uso de la plataforma (cantidad de consultas, horas, modalidad de carga, actividad por usuario) **sin abrir historias clínicas**.
>
> - **Nunca** se guarda en métricas: audio, transcripción, resumen clínico, output IA, prompts, nombres, DNI, email, teléfono, dirección, datos administrativos del paciente, notas médicas/de seguimiento, ni especialidad de interconsulta (puede contener dato clínico). La metadata permitida es una whitelist estricta (`usageEventMetadataSchema`); todo lo demás se rechaza.
> - `recording_duration_seconds` es una **duración técnica aproximada** de la grabación: el audio sigue sin persistirse.
> - Aislamiento por médico vía **RLS** en `consultations` y `consultation_usage_events`. Los helpers de agregación (`lib/metrics/queries.ts`) operan con **sesión + anon key**, nunca service role, y no leen `clinical_summary`/`ai_output`/`doctor_validated_output`.
> - `GET /api/metrics/usage-summary` devuelve solo agregados del médico autenticado (RLS-bound, sin service role).
>
> **Panel admin de uso por profesional (Sesión 15).** El panel `/admin` agrega métricas de uso **por médico** (cards globales + tabla). La capa `lib/admin/usage-analytics.ts` (`import "server-only"`) usa `createAdminClient()` (**service role, bypasea RLS**) y por eso **solo se invoca detrás de `requireAdmin()`** (la page lo hace antes de cualquier query). Lee únicamente columnas técnicas de tres tablas — `doctors` (identidad profesional: nombre/email/matrícula/alta), `consultations` (`status`, `input_mode`, `recording_duration_seconds`, `created_at`, `last_activity_at`) y `consultation_usage_events` (`doctor_id`, `event_type`, `created_at`; la metadata **no se lee**) — y **nunca** `clinical_summary`, transcripciones, `structured_data`, `ai_output`, `doctor_validated_output`, notas de validación/seguimiento, especialidad de interconsulta ni tablas/PII de pacientes. No hay endpoint público de admin analytics: todo se resuelve en el server component detrás de `requireAdmin()`. No se loguean filas, metadata ni PII.
>
> **Dashboard configurable del médico (Sesión 16).** La página `/metrics` (desde UX-01; antes la home `/`) muestra métricas de uso **propio** (cards + gráficos) que el médico elige. Es la contracara del panel admin: agregados de UN solo médico, vía el camino normal **sesión + anon key + RLS**, **sin service role** (`lib/dashboard/` no importa `lib/admin/*` ni `createAdminClient()`). Los agregados (`lib/dashboard/queries.ts`) leen solo columnas técnicas de `consultations` (`status`, `input_mode`) y, para género/edad, **solo** `patients.gender`, `patients.birth_date` y `patients.age` (campos mínimos agregables) — **nunca** nombre, DNI, email, teléfono, dirección, cobertura, `clinical_summary`, `ai_output` ni `doctor_validated_output`. La salida es **siempre por bucket agregado**: jamás una fila/paciente individual; con pocos datos se muestran igual los buckets (sin valores que reidentifiquen). La tabla `doctor_dashboard_preferences` guarda **solo** claves de visualización (jsonb array, dominio cerrado validado con Zod), aislada por RLS (`doctor_id = auth.uid()`, sin DELETE); no contiene datos clínicos ni PII. `GET`/`PATCH /api/dashboard/preferences`: sesión obligatoria, payload `.strict()`, `doctor_id` derivado de la sesión (nunca del cliente), no se loguea el payload, no se envía nada a OpenAI. **Distribución por patologías queda fuera de alcance** (requeriría leer diagnósticos orientativos / normalización clínica): documentada como pendiente.

## Exportación a PDF (Sesión 10)

> **El informe clínico validado se genera on-demand y no se almacena.**
>
> - `GET /api/consultations/:id/final-report` arma el PDF en memoria (runtime Node) con **sesión + anon key + RLS**, nunca service role. Consulta ajena/inexistente → 404 indistinguible; sin sesión → 401; status ≠ `validated` → 409.
> - Fuente: `clinical_summary` + `doctor_validated_output` (la versión firmada por el médico). **No** lee ni incluye transcripción literal (`*_transcript` deprecadas). Las secciones rechazadas no exponen el contenido IA; los diferenciales se presentan como impresión clínica validada, no como diagnóstico cerrado.
> - El PDF **no se persiste** (sin storage, sin blobs en Supabase), no se cachea (`Cache-Control: no-store`) y su contenido nunca se loguea. El audit log `final_report_downloaded` registra solo el evento (`{ status: "validated", format: "pdf" }`), sin PHI.

## Consentimiento

- **Consentimiento antes de grabar**: el médico debe informar al paciente y obtener consentimiento antes de iniciar la grabación. El MVP incluye un recordatorio/checkbox en la UI de grabación; la responsabilidad formal es del médico.

## Separación de entornos

- **Local**: Supabase local con fixtures ficticios. Es el único lugar donde corren las pruebas automatizadas.
- **Piloto** (desde el 2/11/2026, [ADR-034](DECISIONS.md)): el proyecto de producción (`labatagris.com` + Supabase `batagris-frankfurt`; `batagris.vercel.app` redirige). Profesionales y familias invitadas cargan datos reales de sus pacientes o personas cuidadas. Pendientes: revisión legal de la política de privacidad, términos, backups, retención de OpenAI documentada y revisión legal (Ley 25.326).
- **Producción abierta**: fuera de alcance; requiere revisión legal/regulatoria (Ley 25.326, eventual registro como software médico).

Nunca compartir base, claves ni datos entre entornos.

## Terceros (OpenAI)

- A OpenAI se envía: audio (tránsito) y texto clínico. **Minimizar PII**: no enviar nombre/DNI/contacto del paciente en prompts.
- Usar API (no consumer ChatGPT); revisar términos de retención de datos de la API y documentar la configuración elegida antes del piloto.

## UX-05: búsquedas y ficha administrativa

Ver ADR-021 y evidencia `docs/ux/evidence/ux-05/`. Las búsquedas viajan en cuerpos POST, también
hacia PostgREST mediante RPC SECURITY INVOKER; no términos identificatorios en URLs, analytics o
logs. Respuestas de ficha/listado con `Cache-Control: no-store`. Los filtros se conservan únicamente
en memoria del layout autenticado, sin localStorage/sessionStorage/IndexedDB ni historial de URLs.
El detalle utiliza ID opaco para navegación autorizada, no DNI/nombre; RLS + verificación server-side
impiden revelar fichas ajenas. No se agrega telemetría de búsquedas/ediciones ni se envía ficha a IA.

La edición administrativa es explícita y versionada, limitada a campos permitidos. Elegir paciente
no escribe la ficha. Una coincidencia documental requiere resolverla visiblemente; confirmar una
ficha separada no fusiona ni verifica identidad. No se modifica RLS, retención ni política clínica.
Audio/transcripción siguen solo en memoria. El cierre histórico UX-05 no autorizaba UX-04B;
ADR-022 y la sección siguiente describen su autorización y activación local posterior.

## UX-04B y ADR-022: activación verificada por entorno

Esta sección actualiza la referencia anterior a UX-04B diferida: desarrollo y pruebas locales
están autorizados desde el 2026-09-18. [Implementación y evidencia](ux/evidence/ux-04b/implementacion/README.md).
Recuperación y job habilitados en local el 2026-09-21. En remoto, migraciones y job instalados
y comprobados; recuperación activada después de publicar y comprobar la app compatible.
Ver [prueba integrada local](ux/evidence/2026-09-21-prueba-local/README.md).

El parcial es texto clínico sensible, separado del resultado validado. RLS por propietario activo
con bloqueo exacto al vencer; escritura solo por RPC con auth.uid() y comprobaciones explícitas,
sin clave service role ni policies especiales de admin. SECURITY DEFINER se acota a operaciones
cerradas, sin SQL dinámico y con search_path vacío. Las tablas revocan grants de service role;
esto no pretende impedir el acceso técnico del operador postgres, necesario para operación local.

La API de revisión usa cuerpos POST, IDs opacos y `private, no-store`; no registra contenido,
cuerpos de errores, decisiones parciales por sección, diferencias ni hashes del texto parcial.
La referencia del original no va a auditoría. Una respuesta incierta exige consulta antes de otra
operación; no hay sendBeacon, autosave de cierre ni almacenamiento persistente del navegador.
Audio/transcripción siguen exclusivamente en memoria; tampoco se usan en la entidad parcial.

Descarte y validación eliminan contenido en la transacción de cierre. Lectura y purga oportunista
bloquean/eliminan vencidos; pg_cron ejecuta `ux04b_cleanup_tick` cada cinco minutos,
con reintento automático en el siguiente ciclo y aviso operativo en /admin.
La retención B primaria no garantiza ausencia física en WAL, volumen, snapshots o backups.
Por decisión del 2026-09-21 (ADR-022), se acepta que un backup recupere revisiones descartadas
posteriormente. Se muestran pendientes, nunca validadas; conservan vencimiento y aislamiento.
No se exige registro externo de cierres, purga especial tras restaurar ni aprobación de un plazo
residual de copias/WAL para activar durante esta etapa temprana. No se garantiza borrado de copias.
La limpieza ordinaria es automática. Su instalación y ejecución programada se comprobaron
también en remoto; ver [registro](ux/evidence/2026-09-21-migraciones-remotas/README.md).
El aviso administrativo no equivale a notificación externa.

## Extensión de cuidado — CU-03

CU-03 agrega programaciones y declaraciones de ocasiones exclusivamente bajo la autorización de CU-01/CU-02, sin permisos sobre documentos médicos ni adjuntos. Las tablas nuevas tienen RLS y carecen de acceso directo para roles de aplicación; solo RPC acotadas con sesión ordinaria. Los cierres se coordinan mediante trigger en revisiones CU-02 y bloqueo de círculo. Actor/fechas técnicas provienen del servidor; historia inmutable y recibos sin notas de salud, con acción/identificadores/huella. Contratos estrictos, origen/cuerpo acotados, respuestas no-store y contexto descartado al revocar/salir/cambiar paciente. La generación se valida en PostgreSQL; no se aceptan ocasiones arbitrarias del cliente. [Pruebas locales](cuidador/evidence/cu-03/README.md). [Publicación autorizada y comprobaciones Cloud](cuidador/evidence/cu-03/PUBLICACION.md). Sin cambios en la purga de respaldos.

## Resúmenes dirigidos — CU-04 publicado

Nueve tablas nuevas con RLS y sin grants directos de aplicación, revisiones/eventos inmutables y recibos de acción/IDs/huella sin texto de salud. Se usa sesión ordinaria para diario, composición, versiones, publicaciones y exportaciones. La excepción administrativa conserva el guard vigente y se limita a identidad/autorizaciones; no tiene RPC de contenido. Las políticas y helpers privados CU-01/CU-02/CU-03 no se abren al personal médico.

La lectura exige cuenta Auth habilitada, rol profesional/hospital activos, acceso médico vigente a la ficha, autorización concreta no revocada y publicación dirigida vigente. Conocer un ID o compartir hospital no basta. Las fuentes excluidas, miembros no incorporados y adjuntos originales no se exponen; incluso los avisos de cambios médicos se limitan a fuentes incluidas. Reautorizar genera otra identidad y no resucita publicaciones. La baja del publicador conserva historia y publicaciones; los miembros vigentes pueden retirarlas.

Revocación y publicación se serializan en el círculo. El servidor vuelve a autorizar antes de entregar la exportación, después de renderizar el PDF. La interfaz oculta y bloquea ante permiso incierto y revalida cada 15 segundos/foco/conectividad. API, denegación temprana del proxy y exportaciones llevan `private, no-store`; sin URLs públicas, tokens anónimos, datos de salud en almacenamiento del navegador ni envío externo. Retirar impide nuevas lecturas; no recupera copias ya descargadas. [Contratos](cuidador/evidence/cu-04/CONTRATOS.md), [pruebas y límites](cuidador/evidence/cu-04/README.md).

## CU-07 · entrega profesional publicada

La publicación médico→círculo tiene autorización propia: sesión habilitada, autor persistido de la consulta `voice.v1`, hospital activo, paciente/círculo coherentes y destino administrativo autorizado. El lector hospitalario de una revisión no obtiene facultad de publicarla. Se proyectan únicamente campos seleccionados de una revisión confirmada que el servidor vuelve a obtener; no se recibe un documento fuente confiable del navegador. Tablas y helpers privados, historia inmutable, reautorización después de bloqueos y recibos idempotentes. No se amplía el acceso del círculo a revisiones completas, PDF, audio, antecedentes ni respaldos.

La incorporación conserva procedencia protegida; notas y acciones familiares tienen autoría separada. Retirada/reemplazo detienen nuevas organizaciones y autorización final de avisos sin borrar el pasado. La entrega no concede acceso inverso al diario: sigue exigiendo autorización y publicación dirigida CU-04. [Contratos y permisos](cuidador/evidence/cu-07/CONTRATOS.md), [estado de pruebas y publicación](cuidador/evidence/cu-07/README.md). [Publicación autorizada y verificación Cloud](cuidador/evidence/cu-07/PUBLICACION.md), sin activación de proveedores ni aceptación física implícita.

## CU-08 · coordinación publicada

Responsabilidades y relevos usan membresías exactas del círculo; asignar no concede acceso y nadie acepta por otra cuenta. El directorio expone solo vínculo, nombre, rol de cuidado y disponibilidad, sin correos, autorizaciones administrativas, motivos de bloqueo, dispositivos ni otros pacientes. Administración/secretaría y el rol médico no reciben permisos nuevos. Una nueva membresía no hereda compromisos revocados; rehabilitar cuenta/hospital tampoco los revive.

Eventos, recibos y pérdidas de acceso tienen RLS, historia inmutable y ausencia de grants directos de aplicación. RPC acotadas derivan actor/fechas de sesión y servidor, revalidan después de bloqueos y serializan con las operaciones CU-03/CU-07 mediante el círculo. API privada no-store, origen/cuerpo limitados, recuperación por UUID y sin almacenamiento de salud en el navegador. La coordinación permanece en el círculo, fuera de los documentos médicos y prompts, salvo observaciones registradas y seleccionadas explícitamente por el recorrido CU-04. [Contratos](cuidador/evidence/cu-08/CONTRATOS.md), [pruebas locales y límites](cuidador/evidence/cu-08/README.md).

## Landing y formulario de la web — fase B (ADR-036)

- `/` es pública. Con sesión redirige al panel; el resto de la plataforma sigue privado (igualdad exacta en `isPublic`).
- El formulario guarda perfil, nombre, contacto, los campos que la persona completa y su mensaje en `public.web_consultas`. RLS sin políticas y `revoke all`: se escribe solo con la RPC anónima `web_consulta_crear` y se lee solo con `web_consultas_list`/`web_consulta_vista`, que exigen `admin_users`.
- No se guarda la IP: un SHA-256 de la IP con `WEB_FORM_SALT`, solo para el tope de 5 por hora; el listado de administración no lo expone. Tope global de 300 por día. Retención de 12 meses, borrada por la misma RPC.
- El formulario pide no cargar datos de salud. No pasa por IA ni por analítica.
- El aviso por mail va a `WEB_CONSULTA_TO` (info@labatagris.com) con `reply_to` de quien consultó. Los logs llevan solo el perfil y el estado.
- Antispam: campo trampa, tiempo mínimo de 3 s cuando hay JavaScript y casilla «No soy un robot»; un bot recibe el mismo «¡Gracias!» sin guardar nada.
- `/privacidad` declara este tratamiento y usa info@labatagris.com como contacto.


## Idioma de la interfaz (ADR-042) — implementación local

- **Datos guardados.** `account_preferences(user_id, ui_locale)` guarda solo `es-AR` o `en-US`, sin datos de salud.
  - Tiene RLS y no la puede leer ni escribir el cliente.
  - Se cambia con `account_locale()` bajo la sesión propia.
  - `account_locale_init()` lo puede usar solo `service_role`, y solo si la cuenta no eligió idioma.
  - El valor se copia a `auth.users.raw_app_meta_data.ui_locale`, que el cliente no puede escribir. Así el proxy lo lee del `getUser()` que ya hace, sin otra consulta.
- **Cookie `bg-locale`:**
  - Guarda solo el idioma (un año, `SameSite=Lax`, `Secure` en https).
  - Con sesión, manda la preferencia de la cuenta.
  - `?lang=` solo cambia el idioma de quien no tiene sesión.
- **Cabecera interna `x-bg-locale`.** La fija el proxy en cada pedido y pisa la que mande el cliente.
- **Rutas sin cambios.** Siguen intactos los encabezados de privacidad del cuidado (`no-store`, `no-referrer`, `noindex`), las rutas permitidas de Supabase y los destinos de las push.
- **Avisos push.** El payload sigue con códigos y número, sin nombres ni salud. El teléfono arma el texto en el idioma efectivo de la cuenta.
- **`/privacidad` en inglés.** Es una traducción de cortesía y prevalece la versión en español. Necesita revisión legal antes del lanzamiento.
