# CU-18 — Aviso de la mañana y recordatorio del check-in

**Fuente.** Minuta UX del 29/10/2026 de la CEO ([transcripción](origen/2026-10-29-minuta-ux.md)):
- «Notificación matinal: “Tenés 4 cosas para hoy”»;
- «Lo que no se tildó pasa al día siguiente con aviso»;
- «¿Qué día de la semana se envía el recordatorio del check-in semanal?».

**Tajada.** Quinta (C2b) de la fase C. Los avisos quedaron fuera de C1 y C2.

**Estado.**
- Probado en local con el doble de push de CU-06. **Publicado** el 04/11/2026: migración en Cloud antes del merge `80dc571` ([publicación](evidence/cu-18/publicacion/README.md)).
- Usa el canal push de CU-06, activo en producción desde el recorrido QA del 19/10, sin claves ni configuración nuevas ([despliegue](../DEPLOYMENT.md)).
- Falta la prueba de los avisos nuevos en un teléfono real.

**Documentos.** Decisión: [ADR-041](../DECISIONS.md). Diseño: [spec](../superpowers/specs/2026-11-07-cuidado-c2b-avisos-design.md). Plan: [plan](../superpowers/plans/2026-11-07-cuidado-c2b-avisos.md).

## De dónde sale

| Pedido de la minuta | Resultado |
|---|---|
| Notificación matinal «Tenés 4 cosas para hoy» | «Tenés N cosas para hoy.» a la hora elegida (8:00 por defecto). N es lo que queda sin tildar en «Tu día de hoy». |
| Lo no tildado pasa al día siguiente con aviso | Los turnos sin confirmar de días anteriores cuentan en N, igual que en «Quedaron sin confirmar». |
| ¿Qué día se envía el recordatorio del check-in semanal? | Domingo a las 20:00 por defecto (la propuesta del plan). La persona elige el día y la hora. |
| Resumen semanal de pasos y sueño, «como Google Fit» | Fuera: Health Connect y Salud no se leen desde la web. |

## Decisiones (delegadas por el usuario)

- **Avisos de la cuenta, no de una persona.** Se configuran una vez, en «Avisos para vos» de «Mi perfil».
- **El número sale de las reglas de «Tu día de hoy».**
  - Lo calcula el servidor al enviar, con las mismas funciones que la pantalla, para el día del aviso.
  - Con N = 0 no hay aviso: «Tenés 0 cosas para hoy» no sirve.
- **El check-in ya hecho no se recuerda:** si ya está el de esa semana (lunes a domingo), no hay aviso.
- **Sin nombres ni datos de salud.**
  - La pantalla bloqueada solo muestra el número o la invitación al check-in.
  - El aviso de medicación de CU-06 sigue genérico.
- **Todo empieza apagado.**
  - Encender un aviso habilita la cuenta solo si nunca se había decidido y no tiene avisos de medicación elegidos. Si los tiene, habilitarla los mandaría sin que lo pida: queda en pausa, y la tarjeta muestra «Tus avisos están en pausa» con «Reanudar todos mis avisos».
  - Una pausa explícita («Pausar todos mis avisos») se respeta. «Reanudar todos mis avisos» avisa que también vuelven los de medicación.
- **Vigencia de 15 minutos, como CU-06:** si el teléfono está sin conexión a esa hora, ese aviso no llega.
- **Zona del dispositivo al guardar.** Quien viaja vuelve a guardar.
- **Tablas propias sobre el canal de CU-06,** con los mismos dispositivos, cron, worker y service worker, sin tocar el motor de medicación.

## Pantallas

- **«Mi perfil» (`/cuidado/perfil`).** La tarjeta «Avisos para vos», en violeta, entre «Tus datos» y «Llevala en tu celular», con estas partes:
  - **Este dispositivo:**
    - el nombre;
    - «Activar avisos en este dispositivo», con el permiso del navegador, la suscripción y el registro comprobado;
    - «Probar un aviso».
  - **Qué te avisamos:**
    - «Cada mañana, cuántas cosas tenés para hoy», con su hora;
    - «Recordatorio del check-in semanal», con día y hora.
  - **¿Dónde te avisamos?:** los dispositivos vinculados; este va marcado por defecto.
  - **«Guardar avisos»:** confirma con «Listo. Te avisamos a la hora de Buenos Aires.».
  - **«Próximos avisos»:** fecha, «Tu día» o «Check-in», dispositivo y estado.
  - **Pausa:** «Pausaste todos tus avisos» (o «Tus avisos están en pausa») con «Reanudar todos mis avisos». Guardar en pausa dice «Guardamos tus avisos, pero están en pausa. Reanudalos para recibirlos.».
- **«Tu día de hoy» (`/cuidado/hoy`).** «Avisarme cada mañana» al pie.
- **Check-in semanal (`/cuidado/bienestar/semana`).** «Recordármelo cada semana».
- **El aviso:**
  - «BataGris — Tenés 3 cosas para hoy.» abre «Tu día de hoy»;
  - «¿Cómo fue tu semana? Hacé el check-in en BataGris.» abre el check-in;
  - sin sesión, después de ingresar vuelve a esa pantalla.

## Qué cambia en datos y permisos

- **Migración `202611070001_care_notices.sql`** (aditiva):
  - **Tablas:** `care_notice_preferences`, `care_notice_jobs` y `care_notice_attempts`, con RLS y sin permisos directos.
  - **Funciones de la app:** `care_notice_read` y `care_notice_command`, para la sesión.
  - **Funciones del worker:** `care_notice_claim`, `care_notice_authorize` y `care_notice_finish`, solo para `service_role`.
  - **Funciones internas,** sin permisos: generación, mantenimiento y datos del día.
  - **Cron:** `care_reminder_tick` se reemplaza para generar y mantener también estos avisos.
- **Worker `/api/care/reminder-worker`.** Después de los recordatorios de CU-06, usa la capacidad que queda y calcula N.
- **Service worker `/care-sw.js`.** Muestra el payload `v: 2` (tipo y número) y abre `/cuidado/hoy` o `/cuidado/bienestar/semana`.
- **Volver después del ingreso.** `careNoticeReturn` acepta esas dos rutas exactas.
- **Política de privacidad.** Los servicios de avisos transportan, además del recordatorio genérico, cuántas cosas hay para hoy o la invitación al check-in, sin nombres ni datos de salud.

## Límites

- **Los avisos nuevos no llegaron todavía a un teléfono real.** El canal de CU-06 sí: pasó los 6 casos de push real en un Moto G23 el 19/10 ([QA](evidence/qa-produccion/README.md)). Falta la prueba externa de C2b en el teléfono de quien autorice ([caso preparado](evidence/cu-06/PRUEBA_EXTERNA.md)), antes de contarle a las familias.
- **Lo probado es local:** la base, el cron, el worker y el cifrado son reales. El permiso, la suscripción y la presentación en el teléfono están simulados.
- **El número usa los datos que la base tiene a la hora del aviso.** Si alguien tilda algo justo después, el aviso no se corrige.
- **iPhone y iPad** necesitan la plataforma instalada en la pantalla de inicio (iOS 16.4 o posterior), como CU-06.
