# CU-06 — Inicio de una nueva sesión

Traspaso de CU-05 preparado el 15 de octubre de 2026 por pedido del usuario: «aplica migraciones, comitea y pushea. Cerremos CU-05 y dejemos todo listo para CU-06». Código de aplicación `6886492`, migraciones Cloud verificadas y Vercel READY con 43 controles públicos aprobados. El cierre documental posterior y los identificadores de publicación están en [PUBLICACION CU-05](evidence/cu-05/PUBLICACION.md). Revalidar siempre `git status`, instrucciones y estado remoto; no retroceder a los commits históricos. **CU-06 no está implementado. Este documento prepara su sesión; no activa avisos ni define un proveedor de notificaciones.**

## Base que recibe CU-06

- Repositorio `/home/mat/Work/bata-gris`, rama `main`, remoto `BataGris/bata-gris`.
- Aplicación web actual, también móvil. Supabase **batagris-frankfurt** (`mvqonjpsxzrxevtgpgjv`, `eu-central-1`) y Vercel **batagris**, funciones `fra1`, [web existente](https://batagris.vercel.app). No usar el Supabase separado, Netlify ni servicios del HTML.
- CU-01: cuentas propias, invitaciones administrativas a fichas existentes, círculos/membresías, selección explícita de paciente y revocación. Solo administración habilita o revoca vínculos.
- CU-02: carga familiar revisada, versiones inmutables, fuente y profesional declarados, corrección/suspensión/reanudación/archivo, respaldos privados JPEG/PNG/PDF.
- CU-03: organización revisada ligada a `instruction_id + source_version`, ocasiones calculadas por PostgreSQL y resultados declarados/corregibles. Conservación del pasado y de sus zonas. **No hay recordatorios efectivos.**
- CU-04: novedades/preguntas compartidas con historia; resúmenes deterministas, selección, versión guardada y publicación dirigida como acciones distintas. Administración habilita un médico concreto; un integrante comparte una versión revisada. Copia/PDF/pantalla derivan del mismo documento.
- CU-05: entrada por foto/dictado/texto, guía y corrección por campo, escucha por partes, preferencias es-AR/es-MX/es-ES, confirmación explícita, procedencia familiar y temporales privados. Migraciones aditivas `202610140008`/`202610140009`; limpieza cada minuto de propuestas vencidas a los 30 min. No cambió los contratos históricos incrustados en programaciones/resúmenes ni abrió permisos de consulta médica.
- El flujo clínico vigente sigue siendo **voice.v1**. Su cola, audio, permisos, revisión y worker no son infraestructura abierta a cuidadores ni a notificaciones de cuidado.

## Límite real que debe conservarse del cierre CU-05

El usuario autorizó publicar la implementación con los límites documentados. **El cierre de código no equivale a aceptación completa de foto/voz.** La prueba externa consumió cinco llamadas autorizadas: cuatro respuestas de imagen no aceptables y una transcripción de audio sintético con una omisión de nombre. El adaptador rechaza texto corrupto antes de devolver el borrador; el último rechazo fue comprobado contra el proveedor real y reproducido sin red. [Resultados y costos](evidence/cu-05/PRUEBA_EXTERNA.md).

El proveedor de cuidado permanece deshabilitado en la configuración publicada: requiere `CARE_ASSIST_ENABLED=1` y `CARE_OPENAI_API_KEY` dedicada. El código no hereda la clave clínica. Publicar o migrar no autoriza activarlo ni hacer más llamadas pagas. La carga manual sigue disponible; la escucha requiere una voz española que el navegador declare local. No hay fallback remoto oculto.

Pendientes propios de CU-05: resolver y validar extracción/separación de foto, comprobar habla humana/micrófono físico, síntesis nativa audible, Safari/iPhone y lector de pantalla. Chromium 152 Linux tuvo captura con audio inyectado, proveedor/síntesis simulados en el circuito integrado y lista nativa de voces vacía. No presentar esa evidencia como voz real de punta a punta. Estos pendientes no deben ocultarse al avanzar CU-06 ni convertirse implícitamente en su implementación.

## Alcance a planificar para CU-06

**Recordatorios efectivos y preferencias**, según el [orden de segmentos](README.md) y [producto CU-00](CU-00_PRODUCTO.md). El aviso ayuda a recordar una ocasión autorizada; no confirma cumplimiento, lectura médica, disponibilidad de atención ni eficacia clínica. Su envío/entrega/lectura son estados distintos de realizada/no realizada/sin registro.

Crear `docs/cuidador/CU-06_RECORDATORIOS.md` antes del código. Definir el recorrido y una implementación concreta, con documentación oficial vigente y evidencia propia. Las decisiones siguientes pertenecen a ese plan; todavía no hay un canal contratado o activado:

1. Canal inicial viable en la web actual, soporte real de escritorio/móvil, permiso explícito y alternativa cuando no está disponible. Contrastar Web Push, requisitos de instalación, HTTPS, navegador y servicios externos; no prometer entrega con la pestaña cerrada mediante timers del cliente. No inferir aplicación nativa, WhatsApp, SMS o correo desde el HTML.
2. Quién solicita el aviso, a qué cuenta/dispositivo llega y su alcance por paciente. La membresía del círculo no consiente recibir avisos en todos sus dispositivos. Preferencias aisladas, pausa, cancelación y eliminación de una suscripción. CU-06 no asigna responsables ni implementa relevos CU-08.
3. Relación exacta con la programación/versión y `schedule + key` de CU-03. Reutilizar el motor PostgreSQL, sus fechas, zonas y DST. No derivar otro motor de recurrencias en JavaScript ni crear obligaciones a partir de pautas condicionales no declaradas.
4. Momento elegido para recordar, separado de la pauta recibida. «Mañana y noche» no fija horas; «dos veces al día» no equivale a «cada doce horas»; fecha desconocida no es hoy. Si falta una hora necesaria para el canal, pedir una elección explícita de organización/aviso y mostrar su significado.
5. Datos mínimos del aviso y privacidad en pantalla bloqueada/dispositivos compartidos. Definir texto genérico por defecto, navegación autenticada y revalidación al abrir. No incluir tratamiento, nombres, fotos, transcripciones o tokens de acceso por conveniencia.
6. Cola/trabajos acotados de cuidado solo si el canal los necesita: actor y contexto autorizados, recurso específico, cuotas, vencimiento, idempotencia, reintentos limitados, entrega incierta y limpieza. Una clave de proveedor existente no habilita consumo. Justificar cualquier worker privilegiado sin reutilizar permisos clínicos.
7. Cancelación efectiva ante cambio/cierre/suspensión/archivo de pauta, revocación, cuenta/hospital deshabilitado o baja de suscripción. Revalidar inmediatamente antes de enviar. Conservar historia sin resucitar avisos al reautorizar. Definir qué pasa con un aviso ya entregado; no prometer retirarlo si el canal no permite hacerlo.
8. Concurrencia y recuperación: doble clic, dos pestañas/instancias, trabajo duplicado, respuesta perdida, reloj del servidor, desconexión, dispositivo vencido y fallos del proveedor. No marcar realizada ni modificar notas o resultados al entregar/abrir un aviso.
9. Accesibilidad: controles grandes y con nombre, teclado/foco, mensajes breves y adaptación de interfaz. Reutilizar escucha/guías CU-05 donde corresponda, con sus límites reales y sin reproducir salud automáticamente. No depender solo de color, sonido o iconos.
10. Configuración y activación separadas del código; presupuesto, datos enviados, retención, credenciales servidor y condiciones de pruebas reales. Sin secretos, cuerpos de salud ni identificadores de suscripción en logs públicos.

## Invariantes y lecturas obligatorias

Leer `README.md`, `CLAUDE.md`, instrucciones aplicables, `docs/cuidador/README.md`, `ESTADO.md`, CU-00 a CU-05 y las evidencias/contratos/publicaciones de CU-02 a CU-05. El traspaso `CU-05_CONTINUIDAD.md` es histórico y no manda volver a implementar CU-05. Leer `docs/ux/VOICE_CONSULTATION.md`, `docs/AI_GUARDRAILS.md`, `docs/CLINICAL_SAFETY.md` y `docs/SECURITY_AND_PRIVACY.md`.

Referencias obligatorias: `el HTML de referencia de la CEO` y `/home/mat/Work/Bata_Gris_resumen.pdf`. Leer HTML/CSS/JS por bloques y redefiniciones, omitiendo binarios. Recorrer recordatorios/organización/preferencias/navegación en navegador aislado con datos ficticios; bloquear o simular red, micrófono y reconocimiento antes de ejecutar el original. Su interfaz no demuestra entrega real ni permisos correctos. Conservar DM Sans/Syne locales, paleta, tarjetas, lavanda, modales/acordeones, contexto paciente/hospital y navegación móvil/escritorio. Comparar 320/390/1440.

Contrastar `lib/care/{contracts,instructions,follow-up,news,summaries,summary-presentation,server,request-origin,assistance,assistance-server}.ts`, `components/care/`, `components/care/use-care-io.ts`, `app/cuidado/`, `app/api/care/`, migraciones/tests SQL y generadores. Especial atención a `care_follow_occasions`, cierres, resultados y permisos; los helpers privados no se vuelven RPC públicas por necesitar un aviso.

Preservar autoría obtenida en servidor, administración sin contenido por su rol y médico sin membresía implícita. Sondeo exitoso conserva formularios/foco; permiso incierto bloquea contenido y detiene audio. Cambiar paciente/cuenta, salir o revocar descarta el contexto. Salud solo en memoria del navegador, sin localStorage/sessionStorage/IndexedDB/cola offline. No guardar al cerrar.

`outcome=null` sigue siendo retirada; fecha declarada es distinta de `recordedAt`. Los snapshots y publicaciones CU-04 son inmutables. Canceladas fuera del denominador; pendientes, sin registro y no realizadas siguen diferentes. No enviar el diario o los resúmenes a prompts clínicos ni inferir urgencia, causalidad o recomendaciones terapéuticas.

## Entorno, pruebas y entrega de la nueva sesión

Supabase local habitual: API **55321**, Postgres **55322**, aplicación **3125** mediante `node scripts/serve-care-local.mjs build` y `start`. Revalidar disponibilidad antes de usar. El runner vacía claves pagas; `start --assist-fixture` es exclusivamente una simulación explícita de CU-05 con red externa bloqueada. No heredar la autorización agotada de sus cinco llamadas.

Crear `docs/cuidador/evidence/cu-06/`. Revisar rutas de salida antes de ejecutar scripts: no sobrescribir evidencia CU-01 a CU-05; `check-care-public.mjs` ahora apunta por defecto a CU-05 y acepta `CARE_PUBLIC_OUTPUT`. Usar Auth/Postgres locales reales con pacientes ficticios. No resetear bases ni borrar datos existentes; migraciones nuevas/aditivas, sin editar las ya publicadas.

Probar activación, permisos denegados, preferencias, envío/entrega fallida o incierta, expiración, cuotas, concurrencia, revocación con el mismo JWT, cancelación por cambios de pauta, acceso por otro círculo/hospital y reapertura autenticada. Verificar que un aviso nunca escribe cumplimiento. Distinguir proveedor real/mock, dispositivo físico/emulación y lector de pantalla/axe. Una notificación simulada no prueba entrega real con navegador cerrado.

Ejecutar lint, build/TypeScript, generadores, SQL, pruebas del canal elegido y regresiones pertinentes de CU-01 a CU-05, voice.v1, hospitales/agenda si se afectan. No ejecutar pruebas pagas o envíos reales por estar accidentalmente incluidos en una suite. Completar el trabajo independiente y preparar una prueba concreta con destinatario ficticio, datos y costo antes de solicitar una autorización externa necesaria.

No implementar CU-07, CU-08, CU-09, gastos/trámites/comunidad, planes comerciales, chat médico, atención humana, alertas clínicas, cambios de agenda, diagnósticos, recomendaciones terapéuticas, resumen generativo ni aplicación nativa. La purga global de respaldos CU-02 sigue siendo un pendiente separado.

## Pedido para pegar en una nueva sesión

> Implementá exclusivamente CU-06 — Recordatorios efectivos y preferencias — en `/home/mat/Work/bata-gris`. Leé `docs/cuidador/CU-06_CONTINUIDAD.md`, `ESTADO.md`, la publicación y los límites de CU-05, y las referencias obligatorias HTML/PDF. Revalidá git, instrucciones, aplicación y Supabase existentes; preservá cambios. Esta sesión está autorizada a escribir el plan técnico detallado `docs/cuidador/CU-06_RECORDATORIOS.md` y después implementarlo con código, interfaz, contratos, migraciones aditivas y pruebas locales. No te quedes en una propuesta. Reutilizá el motor y permisos CU-03, la revisión/autoría CU-02, la inmutabilidad CU-04 y las capacidades reales CU-05; no confundas entrega de un aviso con cumplimiento. Resolvé decisiones rutinarias y consultá contradicciones materiales o autorizaciones externas concretas. No uses cuentas reales, no envíes mensajes/notificaciones reales ni consumas APIs pagas sin autorización específica; no resetees bases, migres Cloud o hagas push/despliegue por heredar esta publicación. Conservá evidencia propia sin sobrescribir CU-01 a CU-05, separá real de simulado y documentá activación, retención, revocación, recuperación, límites y recorrido. CU-07 y posteriores siguen fuera de alcance.
