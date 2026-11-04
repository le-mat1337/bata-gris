# CU-16 — Gastos y turnos por voz, y «Escuchar mi día»

Minuta UX del 29/10/2026 de la CEO, punto 4 «Todo por voz» ([transcripción](origen/2026-10-29-minuta-ux.md), pantalla `04-voz-gasto.png`). Tercera tajada (C3) de la fase C. Rama `cuidado/C3-voz`, desde `main` / `0cc7048` (C1 y C2 publicados). Probado en local con el proveedor simulado y la estructuración con el proveedor real; **publicado** el 5/11/2026 (merge `2ffb1c7`; [publicación](evidence/cu-16/publicacion/README.md)). Decisión: [ADR-039](../DECISIONS.md). Diseño: [spec](../superpowers/specs/2026-11-05-cuidado-c3-voz-design.md); plan: [plan](../superpowers/plans/2026-11-05-cuidado-c3-voz.md).

## De dónde sale

| Pedido de la minuta | Resultado |
|---|---|
| Usar la plataforma hablando, «incluso para cargar gastos», empezando por gastos, turnos y medicación | «Cargar por voz» en Gastos y en Turnos y médicos de cada persona. La medicación ya se dictaba en Medicación («Desde foto, voz o texto», CU-05). |
| Antes de guardar, repetir lo entendido y pedir confirmación «con un botón grande o diciendo sí» | «Entendí esto. ¿Lo guardo?» con las filas, «Escuchar lo que entendí» y «Sí, guardar». Sin «decí sí» (ver decisiones). |
| Lectura en voz alta de pantallas y recordatorios; «¿Qué tengo hoy?» | «Escuchar mi día» en «Tu día de hoy». Las pantallas de CU-05 ya tenían «Escuchar». |
| «Cada uso de voz pasa por la IA; hay que seguirlo si crece» | Dos llamadas por dictado con los topes de CU-05; consulta de uso semanal en `docs/DEPLOYMENT.md`. |
| Monedas por voz | C4. |

## Decisiones (delegadas por el usuario)

- **Se extiende la asistencia de CU-05, no una vía nueva:** hereda topes, vencimiento, consentimiento y reglas de registros ya revisados.
- **Confirmación solo con el botón.** Un «sí» dentro del dictado podría ser mal transcripto y guardar un gasto equivocado, y CU-05 ya lo prohíbe.
- **Las fechas relativas las resuelve el teléfono, no la IA.** «El lunes» dicho un lunes es el de la semana que viene, con aviso.
- **Si falta el monto, o el médico o la especialidad, no se guarda:** «Corregir» abre el formulario con lo entendido.
- **Turno con solo la especialidad:** la especialidad se usa como nombre de quien atiende.
- **Sin dictado para gastos y turnos propios** de la cuidadora, que no tienen círculo.
- **Sin procedencia «cargado por voz»** en el ítem.

## Pantallas

- **Gastos y Turnos y médicos de una persona.** El botón «Cargar por voz» abre una tarjeta con «Hablá, yo lo anoto.» y un ejemplo:
  1. Grabar, detener y enviar a transcribir; revisar la transcripción y «Usar esta transcripción».
  2. La transcripción como globo, «Entendí esto. ¿Lo guardo?» y el grupo «Nuevo gasto · Alex» (Monto, Categoría, Detalle, Fecha) o «Nuevo turno · Alex» (Con, Día, Hora), con avisos y advertencias.
  3. «Escuchar lo que entendí», «Sí, guardar», «Corregir» y «Volver a dictar».
- **«Tu día de hoy».** «Escuchar mi día» lee el conteo y cada grupo con sus filas.

## Qué cambia en datos y permisos

- **Migraciones:**
  - `202611050001_care_assist_voz.sql` recrea `care_assist_begin`. La única diferencia es qué se puede estructurar.
  - `202611050002_care_assist_voz_contracts.sql` regenera los contratos: formularios nuevos y `quick` en el resultado, no obligatorio en la base.
- **Política de privacidad actualizada el 5/11/2026.**

## Límites

- Probado con el proveedor simulado y el micrófono falso de Chromium, y la estructuración con el proveedor real (tres frases ficticias, [evidencia](evidence/cu-16/README.md#proveedor-real)). Falta la transcripción de audio real con estos prompts y un teléfono.
- Interpretar «a las tres» sin «de la tarde» queda sin hora, con aviso: hay que corregirla.
- «El 12 de noviembre» sin año toma el próximo 12 de noviembre (turno) o el último (gasto), con aviso. «El lunes pagué…» en un gasto no se resuelve: queda hoy, con aviso.
- Los gastos y turnos propios de la cuidadora (sin círculo) no se dictan: la minuta pide «todo por voz» y esto queda pendiente.
