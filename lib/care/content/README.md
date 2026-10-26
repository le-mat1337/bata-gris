# Contenido configurable del portal de cuidado

Estos archivos se editan sin tocar código. Se leen al compilar: después de cambiarlos hay que volver a desplegar. Los tests (`npm run test:care:zarit`, `npm run test:care:location`) comprueban que sigan teniendo la forma esperada.

## Escala de sobrecarga del cuidador (Zarit)

| Archivo | Qué contiene |
|---|---|
| `zarit_items.es.json` | Los 22 ítems: `id` (1 a 22), `texto` y `area`. |
| `zarit_scoring.json` | Los perfiles de corte y cuál está activo. |
| `zarit.es.json` | Todos los textos de las pantallas, las opciones de respuesta y los mensajes por nivel. |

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

## Contenido de ejemplo de la Red y de Para vos

`red_ejemplo.json` tiene publicaciones, encuentros y eventos de ejemplo. La red todavía no está abierta: todo se muestra con el aviso «Contenido de ejemplo».

Cada elemento lleva `pais` y, si corresponde, `ciudad`. Con `"pais": "*"` es online y lo ve todo el mundo. Las pantallas muestran lo de la ciudad de la persona y, si no hay ciudad, lo de su país. «CABA» y «Capital Federal» cuentan como Buenos Aires, y «CDMX» como Ciudad de México.
