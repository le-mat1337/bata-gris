# CU-17 — Gastos en la moneda de cada país

Minuta UX del 29/10/2026 de la CEO, «Gastos en la moneda de cada país» ([transcripción](origen/2026-10-29-minuta-ux.md)). Cuarta tajada (C4) de la fase C. Rama `cuidado/C4-moneda`, desde `main` / `27dfcd2` (C3 publicado). Probado en local con el proveedor simulado; **publicado** (merge `72c1ead`; [publicación](evidence/cu-17/publicacion/README.md)). Decisión: [ADR-040](../DECISIONS.md). Diseño: [spec](../superpowers/specs/2026-11-06-cuidado-c4-moneda-design.md); plan: [plan](../superpowers/plans/2026-11-06-cuidado-c4-moneda.md).

## De dónde sale

| Pedido de la minuta | Resultado |
|---|---|
| Registrar los gastos en la moneda del país de registro: pesos argentinos, balboas o dólares, colones, soles, pesos uruguayos y quetzales | Cada gasto guarda la moneda de la cuenta, que sale del país del perfil. Panamá va en dólares. |
| La moneda se puede cambiar en el perfil | «Moneda de tus gastos» en el perfil, con «Según tu país (…)» y la lista de monedas. |
| Montos con el formato de cada país (separadores y símbolo) | Formato del país y un símbolo que distingue monedas que en su país se escriben igual («$U», «US$»). Pesos argentinos sin cambios («$25.800»). |
| Por voz, si nombra otra moneda, preguntar antes de guardar | «¿En qué moneda lo guardo?» en la tarjeta de «Cargar por voz»; «Sí, guardar» espera la elección. |
| Totales y resúmenes en la misma moneda; ¿dos monedas si la familia vive en dos países? | Sin conversión: cada total, categoría y resumen suma por moneda («$25.800 + US$ 50»). |

## Decisiones (delegadas por el usuario)

- **Panamá en dólares:** la minuta dice «balboas o dólares» y el balboa vale lo mismo. Nombrar balboas por voz es lo mismo que dólares.
- **Gastos sin moneda = pesos argentinos:** todos se cargaron con el formato en pesos antes de C4.
- **«Dólares» en una cuenta que no es en dólares pregunta.** La minuta dice que con «dólares» se usa la moneda del país: aplica a Panamá y los demás países en dólares. En Argentina, guardar 50 dólares como 50 pesos sería un error, así que se pregunta.
- **Sin conversión ni cotizaciones;** si hay dos monedas, dos totales.
- **Corregir un gasto conserva su moneda,** aunque después cambie la de la cuenta.
- **Montos con «,» o «.»:** el teclado del teléfono pone el separador de su región. Una o dos cifras detrás del separador son centavos y tres, miles.
- **Sin perfil no hay gasto nuevo:** si no se puede leer el perfil, «Agregar gasto» y «Cargar por voz» esperan con «No pudimos consultar en qué moneda van tus gastos» y «Reintentar». La moneda de un gasto no se cambia después, así que no se supone ninguna.
- **«Corregir» desde la voz sin elegir** lleva la moneda nombrada al formulario, que la muestra («Monto en dólares») antes de guardar.
- **Por voz solo las monedas de la lista.** Otra («libras») queda en la moneda de la cuenta, con la advertencia del proveedor.

## Pantallas

- **Gastos de una persona.**
  - El formulario dice «Monto en pesos uruguayos», muestra el símbolo y la ayuda «En pesos uruguayos: los centavos van después de la coma.»
  - La lista muestra cada gasto con su moneda.
  - El total del encabezado, «Por categoría» y el resumen para compartir suman por moneda.
- **«Mi perfil» (`/cuidado/perfil`).** «Moneda de tus gastos».
- **«Cargar por voz» en Gastos.** Si se nombró otra moneda:
  - la fila «Monto» dice «Elegí la moneda»;
  - aparece «¿En qué moneda lo guardo?» con «En dólares US$ 50» y «En pesos argentinos $50», y la aclaración «No convertimos el monto»;
  - «Escuchar lo que entendí» lo pregunta también.

## Qué cambia en datos y permisos

- **Ítems:** `gastoSchema.moneda` (código de tres letras, opcional) en el JSON del gasto; `moneda` (opcional, nula = según el país) en el perfil. Sin migración de tablas ni de permisos.
- **Migración `202611060001_care_assist_moneda_contracts.sql`:** regenera los contratos de la asistencia con `quick.moneda`, no obligatoria para aceptar resultados de C3. Se aplica en Cloud antes del merge.
- **Prompt `care-voz-gasto.v2`:** suma `gasto.moneda`. `care-voz-turno.v1` no cambia.
- **Política de privacidad:** sin cambios; la moneda no es un dato personal nuevo.

## Límites

- Probado con el proveedor simulado. La prueba con el proveedor real del prompt `v2` está lista (cuatro frases, una en dólares) pero no se corrió: son llamadas pagas y falta la autorización para C4.
- Los gastos propios de la cuidadora («Yo») usan la misma pantalla y la moneda de su cuenta; la prueba de navegador cubre Gastos de una persona.
- Cambiar la moneda de la cuenta no cambia los gastos ya cargados ni convierte nada: una familia que se muda ve dos totales.
- Una persona cuidada no tiene moneda propia: cada gasto va en la moneda de quien lo carga.
