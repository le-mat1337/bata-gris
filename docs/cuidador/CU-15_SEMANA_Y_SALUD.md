# CU-15 — «¿Cómo fue tu semana?», puntaje de bienestar y enfermedades crónicas con consentimiento

Minuta UX del 29/10/2026 de la CEO, punto 2 y la tarjeta «Cómo estás vos» del punto 3 ([transcripción](origen/2026-10-29-minuta-ux.md), pantallas `03-checkin-semanal.png` y `01-inicio.png`). Segunda tajada (C2) de la fase C. Rama `cuidado/C2-semanal`, sobre `cuidado/C1-inicio-hoy` (sin publicar). Probado en local y **publicado** el 4/11/2026 (merge `af0e016`; [publicación](evidence/cu-15/publicacion/README.md)). Decisión: [ADR-038](../DECISIONS.md). Diseño: [spec](../superpowers/specs/2026-11-04-cuidado-c2-semana-design.md); plan: [plan](../superpowers/plans/2026-11-04-cuidado-c2-semana.md).

## De dónde sale

| Pedido de la minuta | Resultado |
|---|---|
| Check-in semanal «¿Cómo fue tu semana?» con las cinco preguntas de la maqueta y «Guardar y ver mi score» | `/cuidado/bienestar/semana`, con «Guardar y ver mi puntaje» y consentimiento |
| Las respuestas alimentan el score de bienestar; el score es solo para el cuidador | Puntaje de 0 a 100 calculado en el servidor, privado de la cuenta, con historial y «Borrar mi historial» |
| Inicio: «Cómo estás vos» con el score y «Tu bienestar bajó esta semana» | El anillo con el número, la tendencia y «Hacer el check-in semanal» o «Ver tu semana» |
| Un consejo corto según cómo vino la semana | Un consejo por semana; si fue muy pesada, también recursos de apoyo del país |
| «¿Tenés alguna enfermedad crónica?», opcional, con consentimiento explícito, nunca en reportes a empresas, para recordarle sus controles | La pregunta espera el consentimiento, se puede retirar borrando, y «Tus controles» invita a cargar el próximo turno propio |
| Notificación del check-in semanal y resumen semanal de pasos y sueño | Fuera de esta tajada: los avisos push van en C2b; pasos y sueño no son posibles desde la web |

## Decisiones (delegadas por el usuario)

- **Puntaje: 20 puntos por respuesta** (la propuesta del plan para la pregunta abierta de la minuta). Tendencia con 5 puntos de diferencia.
- **Uno por semana, de lunes a domingo**, en la zona de la cuenta. Rehacerlo reemplaza el de esa semana.
- **Anillo violeta sin color por nivel:** no es un semáforo.
- **«Cómo estás vos» muestra el semanal** y deja de recordar el check-in diario de CU-09, que sigue en Bienestar «Hoy».
- **«Prefiero no responder» no se guarda:** la próxima visita vuelve a preguntar, sin insistir con avisos.
- **«Tus controles» no fija frecuencias de control:** invita a cargar el turno propio.
- **Los avisos push van en C2b.**

## Pantallas

- **«¿Cómo fue tu semana?»** (`/cuidado/bienestar/semana`):
  - las cinco preguntas como grupos de opciones, con los extremos escritos en las escalas de 1 a 5 («1 es nada · 5 es muchísimo»);
  - la casilla «Acepto guardar mis respuestas y mi puntaje…» y «Guardar y ver mi puntaje»;
  - el resultado: anillo, tendencia, semana, consejo con su enlace, aviso orientativo y «Rehacer el de esta semana»;
  - «Tus semanas», con «Borrar mi historial» y su confirmación.
- **Bienestar «Hoy»:** la tarjeta «¿Cómo fue tu semana?».
- **Inicio, «Cómo estás vos»:** la semana, «Tus notas privadas» y «Solo vos ves esto.».
- **Mi perfil de bienestar:**
  - antes de «¿Tenés alguna enfermedad crónica?» aparece el consentimiento;
  - con consentimiento, la lista y «Retirar mi consentimiento y borrar»;
  - si había enfermedades guardadas, «Conservar» o «Borrar»;
  - «Tus controles».

## Qué cambia en datos y permisos

- **Migración `202611040001_care_weekly.sql` (aditiva):**
  - tabla `care_weekly_checkins`;
  - funciones `care_weekly_score`, `care_weekly_zone`, `care_weekly_list`, `care_weekly_write` y `care_weekly_delete_all`;
  - solo `authenticated` ejecuta las tres de la API, y la tabla no tiene grants.
- **API `/api/care/weekly`:** GET, POST y DELETE, con la misma sesión y respuesta privada que la escala de sobrecarga.
- **Perfil personal:** suma `saludConsentimiento`.

## Límites

- No hay notificación push del check-in: la invitación aparece al abrir la plataforma (C2b).
- Sin zona confirmada en Bienestar, la semana usa la zona del dispositivo; si se viaja, la semana puede cambiar de día de corte.
- Probado en Chromium con cuentas ficticias; falta un teléfono real.
