# Contenido configurable del portal de cuidado

Estos archivos se editan sin tocar código. Se leen al compilar: después de cambiarlos hay que volver a desplegar. Los tests (`npm run test:care:zarit`, `npm run test:care:location`) comprueban que sigan teniendo la forma esperada.

## Escala de sobrecarga del cuidador (Zarit)

| Archivo | Qué contiene |
|---|---|
| `zarit_items.es.json` | Los 22 ítems: `id` (1 a 22), `texto` y `area`. |
| `zarit_scoring.json` | Los perfiles de corte y cuál está activo. |
| `zarit.es.json` | Todos los textos de las pantallas, las opciones de respuesta y los mensajes por nivel. |
| `zarit.en.json` | Los mismos textos de pantalla en inglés (sin las opciones, que son parte del instrumento licenciado), más `perfiles`: nombre, cita y etiqueta de cada nivel en inglés. |
| `zarit_items.en.json` | La versión oficial en inglés del instrumento: `licencia`, `fuente`, las cinco `opciones` y los 22 `items`. Hoy está vacía. |

### Inglés (ADR-042)

Decisión del usuario del 13/11/2026: todo lo que rodea a la escala se traduce, pero los 22 ítems y sus opciones de respuesta quedan en español hasta que la CEO entregue el texto oficial licenciado en inglés.

- Mientras `zarit_items.en.json` no esté completo, la pantalla en inglés muestra los ítems y las opciones en español (con `lang="es"`) y una nota que explica por qué. Usa la validación española y sus cortes, igual que en español.
- Para cargar la versión inglesa, completá `zarit_items.en.json` con `licencia`, `fuente`, `opciones` (cinco, con `valor` de 0 a 4 en orden) y los 22 `items` con el mismo `id` y `area` que el archivo en español. Se usa solo si está completa; si falta algo, sigue el español entero, sin mezclar.
- Con la versión inglesa cargada, la pantalla en inglés calcula con el perfil `zarit_original` (si `zarit_scoring.json` lo tiene). El español sigue con el perfil activo. Cada evaluación guarda su perfil, así que el historial no cambia.
- `zarit.en.json` tiene que tener las mismas claves y marcadores (`{n}`, `{fecha}`…) que `zarit.es.json`, y en `perfiles` una etiqueta por cada nivel de cada perfil. `npm run test:care:zarit` lo comprueba, junto con el tono en inglés: falla si aparece «you failed», «your fault», «you should have» o «severe».

### Texto de los ítems

Los 22 ítems tienen el texto oficial de la versión española de la Zarit Burden Interview (Martín y otros, 1996). La licencia la confirmó la CEO el 26/10/2026; `licencia` y `fuente` lo registran. Si el texto que vino con la licencia difiere en algo:

1. Corregí solo el campo `texto` del ítem en `zarit_items.es.json`, sin cambiar su `id` ni el orden.
2. Las áreas (`salud`, `vida_social`, `economia`, `relacion`, `autoeficacia`) agrupan los ítems para el contenido y no cambian el puntaje.
3. No cambies la cantidad de ítems ni las opciones de 0 a 4: el puntaje y la base esperan exactamente 22 respuestas. Las opciones son las de la versión española: Nunca, Rara vez, Algunas veces, Bastantes veces y Casi siempre.

### Cambiar el perfil de corte

`zarit_scoring.json` trae dos perfiles:

- `es_martin_1996` (activo): 0–24 sin sobrecarga, 25–33 leve, 34–88 intensa.
- `zarit_original`: 0–20, 21–40, 41–60 y 61–88.

Para usar el otro, cambiá `"activo"`. Cada evaluación guarda el perfil con el que se calculó, así que el historial anterior no cambia.

Si modificás las bandas de un perfil, el servidor también tiene que cambiar: la función `care_burden_level` de la base repite la misma tabla. Hacé una migración nueva que la reemplace. `npm run test:care:zarit:sql` compara los 89 puntajes de cada perfil entre la base y este archivo, y falla si difieren.

Antes de publicar, confirmá los cortes en la publicación citada en `cita`; esa cita se muestra en el resultado.

### Textos

Los mensajes por nivel (`mensajes.sin_sobrecarga`, `mensajes.leve`, `mensajes.intensa`) usan el lenguaje que pidió la CEO. Mantené un tono cálido y sin culpas: el test falla si aparece «fallaste» o «grave».

## Recursos de apoyo por país

`recursos_apoyo.json` tiene, por país, el número de emergencias y las líneas de ayuda. Los ven el resultado intenso de la escala, «Para vos» y el SOS de Bienestar.

- La clave del país tiene que coincidir con el nombre de la lista de «Mi perfil» (por ejemplo, `"Costa Rica"` o `"México"`).
- Cada línea lleva `fuente` y `verificado`. **Solo se muestran las que tienen `"verificado": true`.** Antes de marcar una como verificada, confirmala en el sitio oficial del organismo que la presta.
- Hoy hay dos líneas cargadas sin verificar, que no se muestran: la línea nacional argentina 0800-999-0091 (una sola nota de prensa) y «Aquí Estoy» de Costa Rica (las fuentes dan dos números distintos).
- Para sumar un país, copiá la estructura de otro. Si un país no está, la app muestra un texto general y no inventa teléfonos.
- `recursos_apoyo.en.json` (ADR-042) tiene solo los textos en inglés: el nombre del servicio de emergencias y, por cada línea, `nombre` y `detalle`, con las mismas claves de país y en el mismo orden que el archivo en español. **Nunca lleva números, fuentes ni `verificado`**: salen siempre del archivo en español, y el nombre del país sale de `nombrePais` (`lib/care/location.ts`). Los recursos dependen del país del perfil, no del idioma. Si sumás una línea en español, sumá su texto en inglés en la misma posición; si falta, se muestra en español.

## Contenido de ejemplo de la Red y de Para vos

`red_ejemplo.json` tiene publicaciones, encuentros y eventos de ejemplo. La red todavía no está abierta: todo se muestra con el aviso «Contenido de ejemplo».

`red_ejemplo.en.json` (ADR-042) tiene los textos en inglés por lista y por `id`: solo lo que se lee (`sub`, `texto`, `titulo`, `cuando`, `cupo`, `tipo`). Autores, lugares, tonos y «me gusta» salen del archivo en español.

Cada elemento lleva `pais` y, si corresponde, `ciudad`. Con `"pais": "*"` es online y lo ve todo el mundo. Las pantallas muestran lo de la ciudad de la persona y, si no hay ciudad, lo de su país. «CABA» y «Capital Federal» cuentan como Buenos Aires, y «CDMX» como Ciudad de México.

## Idioma de la pantalla

`localized.ts` junta cada archivo en español con su par en inglés: `recursosApoyo(pais, locale)` y `redDeEjemplo(locale)`. Las pantallas lo usan en vez de leer los JSON directamente. Los tests (`npm run test:care:location`) comprueban que las traducciones tengan los mismos países, líneas e ids, y que no traigan teléfonos.
