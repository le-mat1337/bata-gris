# Guía de estilo del inglés (ADR-042)

El inglés de BataGris tiene que leerse como escrito desde cero por una persona nativa de EE. UU. Nada de traducción palabra por palabra. Rigen las mismas reglas de UX-COPY, P3, P5, P9 y C-01 a C-14 que el español; esta guía dice cómo se ven en inglés. Términos: [glosario](glosario.md).

## Voz y tono

- **Persona y registro.** El voseo rioplatense pasa a un «you» directo, cálido y profesional, sin jerga. Al médico se le habla como a un colega; a la familia, como alguien que acompaña, sin culpa (Zarit, bienestar).
- **Lenguaje claro (P5, P9).** Oraciones cortas y palabras comunes («use», no «utilize»). Los términos clínicos van solo del lado médico.
- **Acciones con verbo y objeto.** «Guardá los cambios» → «Save changes»; «Revisá la consulta» → «Review the consultation».
- **Estados con adjetivos o participios (P3):** «Saved», «Pending», «Confirmed».
- **Mayúsculas.** Sentence case en todo: títulos, botones, menús, pestañas. Se escribe «Finish consultation», no «Finish Consultation». Los nombres propios y la marca van con mayúscula.
- **Contracciones** naturales en la interfaz: «we couldn't», «you'll», «don't». En documentos legales y clínicos, sin contracciones.
- **Género.** «cuidador/a», «médico/a» y «Clínico/a» pasan a sustantivos neutros (caregiver, doctor, clinician). Para una persona sin género conocido se usa el singular «they».
- **Errores.** Primero qué pasó, después qué hacer: «We couldn't save the expense. Please try again.» «Reintentá» → «Please try again». Nunca se culpa a la persona.
- **Confirmaciones falsas (C-11).** No se dice «sent», «scheduled» ni «confirmed» si no ocurrió. Se usan los mismos matices que el español: «Saved on this device» no equivale a «Shared».

## Reglas que el inglés también cumple

- **C-08.** En el cuidado no hay porcentajes de adherencia, rachas («streak», «days in a row»), puntajes («score») ni semáforos. Las excepciones C-08a y C-08b rigen solo en sus rutas.
- **C-09.** «Not logged» no es «not done». «Twice a day» no es «every 12 hours». Una fecha desconocida no se convierte en «today».
- **C-06.** No se agregan dosis, frecuencia, vía ni duración que el español no tenga. «Not recorded» nunca es «normal».
- **Landing.** «platform», nunca «app». Sin precios, planes ni pruebas gratis. Solo info@labatagris.com.
- **Leyes y lugares.** Nombres propios argentinos tal cual (Ley 25.326, AAIP, DNI, obra social). La primera vez se aclaran entre paréntesis cuando el lector no los conoce.

## Formato

- **Fechas y horas:** siempre con `lib/i18n/format.ts` / `useFormat()`, nunca a mano. En en-US las horas van en 12 h con AM/PM y los días de calendario en estilo medio («Nov 13, 2026»).
- **Plurales:** ICU (`{count, plural, one {# thing} other {# things}}`). Nunca `n === 1 ? … : …` en el código.
- **Listas:** `formatList` («A, B, and C», con la coma de serie en inglés).
- **Moneda:** se mantiene la regla de ADR-040: el monto se formatea con el país de la moneda, no con el idioma. Solo se traduce el nombre de la moneda.
- **Puntuación:** comillas “ ” en el texto; las «» del español no pasan al inglés. Puntos suspensivos con el carácter «…».
- **Longitud:** el inglés suele ser más corto. Si una etiqueta queda más larga que en español, se busca una más corta antes de tocar el diseño (reflow a 320 px, C-14).

## Variantes del español

La interfaz es solo voseo (es-AR). Unos pocos textos de voz, avisos y preguntas personales del cuidado tienen variante con tú (es-MX/es-ES). Se escriben con `{variant, select, vos {…} other {…}}` solo en `messages/es-AR`; el inglés no lleva `variant`.

## Contenido que no se traduce

- Lo que escribió o dictó una persona: notas, nombres, documentos confirmados, transcripciones.
- Lo que la IA generó y quedó guardado (ADR-042: lo guardado no se retraduce).
- Los ítems licenciados de la escala de Zarit, hasta tener el texto oficial en inglés.
- Los valores de catálogo guardados en español: se muestran con un mapa de presentación por idioma y se guardan sin cambios.
