# Consulta médica por voz — voice.v1

Contrato vigente del MVP, aprobado para reemplazar el circuito anterior sin retrocompatibilidad. Aplica a consultorio y guardia. Cuentas, permisos, preferencias y ficha administrativa quedan independientes del circuito clínico.

## Recorrido

1. Seleccionar paciente o crear ficha breve: nombre, apellido (o sin apellido), documento o nacimiento y género. El género usa las opciones de la ficha completa (femenino, masculino, no binario, otro o no informado) y se guarda en el paciente. El selector muestra el nombre sin el prefijo «Atender a». Las coincidencias de documento requieren una elección explícita; no fusionan fichas.
2. Confirmar consentimiento e iniciar grabación. Pausar/continuar y terminar. Hasta 60 minutos. Al terminar se espera confirmación de todos los fragmentos y se procesa automáticamente.
3. Revisar un documento completo: motivo, resumen, hallazgos, diagnósticos, recomendaciones, tratamiento expresado por el médico, opciones farmacológicas, alarmas, seguimiento y prioridad. Todo el contenido clínico principal es editable. **Finalizar consulta** es la única confirmación médica.

No hay confirmación intermedia del resumen, incorporación por secciones ni requisito de éxito de la IA. Puede escribirse y guardarse una consulta manual. Los diagnósticos sugeridos conservan estado presuntivo hasta una edición médica explícita.

El historial muestra consultas cronológicas, detalle y PDF. Una corrección abre un borrador nuevo del mismo encuentro y conserva todas las versiones confirmadas. Al iniciar una consulta se cargan las últimas versiones confirmadas de las consultas previas del mismo paciente/profesional, incluso si hay una corrección en borrador. Todas se incluyen inicialmente y el médico puede excluir cualquiera o todas. Las opciones se actualizan con la última versión confirmada, sin modificar automáticamente la selección. Si una revisión seleccionada quedó antigua, se ofrece «Actualizar antecedentes», conservando las consultas excluidas. El servidor exige la última revisión al seleccionar y al generar: una petición antigua devuelve `sources_outdated`. Una corrección posterior a la generación no reescribe sus fuentes ni obliga a regenerar para finalizar. La vista «Antecedentes utilizados» muestra los documentos exactos usados por ese análisis; cancelar una edición de contexto restaura esas referencias mediante `cancel_context`, pero una nueva generación vuelve a exigir versiones actuales.

## Espacio de consulta

Pantalla de hasta 1800 px con grabación y revisión en la columna principal; ficha y antecedentes juntos en un panel derecho de 320–360 px. El documento usa el scroll de la página. En escritorio el panel derecho permanece sticky y conserva scroll propio. La ficha muestra documento, nacimiento, cobertura y contacto; su vista completa y el detalle de cada antecedente abren paneles dentro de la consulta sin detener el micrófono. Antes de analizar se muestran cinco antecedentes por vez, con selección visible, “Mostrar más”, “Incluir todos” y “Quitar todos”.

La cabecera compacta reúne enlace de salida y pasos a la izquierda, nombre/edad sobre la ficha derecha. La barra de finalización permanece fija abajo; ResizeObserver mide su altura para reservar espacio al final del documento y limitar el panel derecho. En móvil se usa una sola columna con scroll de página.

Relato clínico usa cabecera turquesa intensa, diagnósticos violeta e indicaciones/seguimiento celeste, con texto blanco, bordes marcados y campos blancos; la prioridad conserva sus cinco colores. Las secciones están abiertas. Los campos clínicos usan `Textarea autoResize` (opt-in; el resto de la aplicación conserva su comportamiento), con una línea inicial para nombres/motivo y dos para relatos. Se ajustan al valor precargado, edición y ancho mediante medición y ResizeObserver, sin altura máxima ni scroll interno. Los estilos de color se acotan a `.voice-flow`.

Los diagnósticos se presentan con nombre de solo lectura, radios nativos Confirmado (verde), Presuntivo (índigo con borde punteado) y Descartado (gris), sin amarillo ni rojo para no confundirse con la prioridad (rework L0) y fundamento de solo lectura desplegable, inicialmente cerrado. Se conservan los estados existentes; descartar reemplaza quitar. «Agregar diagnóstico» abre un formulario con nombre obligatorio, fundamento opcional y estado inicial presuntivo. Solo «Agregar» incorpora la fila al borrador; mientras está abierto se debe agregar o cancelar antes de confirmar la consulta o regenerar. El historial y el PDF conservan el fundamento completo.

El grabador compacto muestra estado y duración, sin contadores de fragmentos ni timestamps de recuperación. Privacidad y límite de 60 minutos quedan en una ayuda desplegable. Los avisos de subida/reintento se muestran cuando requieren atención. Durante procesamiento siguen visibles ficha y fuentes, sin barra de guardado. Al revisar, ficha y antecedentes permanecen a la derecha y el documento ocupa la columna principal. En móvil el panel de contexto aparece debajo del área de consulta, en una sola columna.

En anchos menores de 1024 px se usa una columna, datos administrativos desplegables y controles de grabación sticky. La elección de fuentes persiste al recargar; su fallo de carga nunca se interpreta como ausencia de historia. Las migraciones de este incremento conservan pacientes y documentos existentes.

«Finalizar consulta» se bloquea desde la primera edición hasta confirmar el último borrador, incluyendo los 2000 ms de espera desde la última edición. El estado se lee en el indicador de la barra de finalización y el botón conserva siempre su nombre (rework L0, [ADR-028](../DECISIONS.md)). Durante la escritura y la espera el indicador dice «Cambios pendientes», sin indicador de carga; únicamente durante la solicitud dice «Guardando cambios». Cada nueva edición, incluso en otro campo, reinicia el plazo. Solo hay una solicitud de guardado en curso; las ediciones posteriores se envían cuando termine la anterior y se haya cumplido la pausa, sin sumar una nueva espera completa. Las acciones explícitas que requieren el borrador actualizado conservan el guardado anticipado. La consulta de estado GET cada 3 segundos no guarda datos. Un fallo muestra «Cambios sin guardar» y requiere reintento/comprobación; no se presenta como guardado activo. Las respuestas antiguas no habilitan el cierre si quedan ediciones nuevas. La operación final muestra «Finalizando consulta…» y bloquea nuevos envíos y edición.

## Prioridad orientativa

Desde el rework L0 la prioridad se elige entre seis opciones a la vista (cinco niveles e «Información insuficiente»), cada una con número y etiqueta; el color queda en la opción elegida y en la etiqueta del encabezado, no en todo el bloque. Los colores salen de los tokens `--priority-*` de `app/globals.css`; las clases de `TRIAGE` en el contrato no se usan para pintar.

| Nivel | Color | Etiqueta | Referencia mostrada solo en ayuda |
| --- | --- | --- | --- |
| 1 | Rojo | Inmediata | Inmediato |
| 2 | Naranja | Muy urgente | 10 minutos |
| 3 | Amarillo | Urgente | 60 minutos |
| 4 | Verde | Menos urgente | 120 minutos |
| 5 | Azul | No urgente | 240 minutos |
| Sin asignar | Neutro | Información insuficiente | Sin tiempo |

Escala inspirada en Manchester, no implementación formal, certificada ni validada del protocolo. La IA propone un nivel fundamentado y datos faltantes; el médico puede editarlo. La ausencia de información no asigna automáticamente baja urgencia. Los tiempos no indican una espera segura para el paciente.

## Persistencia y concurrencia

- `voice_sessions`: documento editable, versión optimista, estado IA, captura, antecedentes disponibles y referencias seleccionadas. El borrador no vence. La selección usa el comando versionado `context`; durante procesamiento se bloquea. `available_sources` se calcula en cada lectura sin escribir ni incrementar la versión de la consulta. `cancel_context` restaura exclusivamente las fuentes del análisis existente y no admite referencias del cliente. Después de generar, cambiar fuentes requiere regenerar o cancelar la selección antes de confirmar.
- `voice_revisions`: snapshots confirmados con profesional, paciente, fuentes y generación IA. No se modifican.
- `voice_operations`: identificador de operación y hash de solicitud; reintentos no duplican efectos ni guardan copias del documento.
- `voice_segments`: reserva inmutable, hash, duración y transcripción temporal. El cliente confirma la subida antes de procesar. La recuperación comprueba objetos subidos cuya respuesta se perdió.
- `voice_jobs`: cola durable, lease de tres minutos, hasta tres intentos automáticos, original IA y metadatos. Una respuesta tardía no puede sobreescribir una edición/cierre. La transcripción literal no se copia a los trabajos.
- API clínica bajo sesión/RLS/médico activo. Worker privado con service role; usuarios normales no pueden consumir ni completar trabajos.

Las escrituras bloquean sesión antes de consulta/trabajos. En conflictos de edición el texto local se conserva y el médico carga explícitamente la versión guardada. Una respuesta incierta se comprueba usando el mismo ID de operación.

## Audio y retención

AudioWorklet convierte a PCM mono de 16 kHz y genera WAV independientes cada 15 segundos. El servidor limita cada objeto y la suma de muestras a 60 minutos. El worker verifica cabecera y SHA-256. Una hora fue simulada contra el worklet real, sin esperar una hora de reloj.

Al ocultar la pestaña se pausa la grabación. Al cerrar se detiene el micrófono. Solo son recuperables los fragmentos que alcanzaron Storage; el fragmento en curso y los pendientes pueden perderse. No se promete grabación con la pantalla bloqueada o en segundo plano móvil.

El acceso al audio vence al confirmar o 24 horas después del inicio. La confirmación elimina la transcripción en la misma transacción. `voice-retention` elimina transcripciones vencidas cada minuto; `voice-worker` retira objetos expirados/huérfanos con la API de Storage. Si el worker no está disponible, la eliminación física se retrasa, aunque RLS ya impide leer el audio vencido. Supervisar ambos jobs y la disponibilidad del worker antes de habilitar un entorno.

## Generación

Contratos y prompt canónicos: `supabase/functions/_shared/voice/`. Transcripción `gpt-4o-transcribe`; nuevos análisis `gpt-6.1-sol`, prompt `voice-consultation.v2` y razonamiento `low`, mediante Responses con `store:false` y JSON Schema estricto. Se mantienen 10.000 tokens máximos de salida y 110 segundos de timeout. La búsqueda de referencias se restringe a dominios oficiales y consultas genéricas. Las opciones farmacológicas requieren citas de búsqueda efectivas, no solo URLs escritas en el JSON. No se genera posología; las indicaciones dictadas por el médico se separan de las opciones sugeridas.

El worker resuelve el perfil por el par `model`/`prompt_version` de cada trabajo. Los pendientes v1 conservan `gpt-5.4-mini`, razonamiento `low` y el prompt original congelado; no se reescriben trabajos ni revisiones históricos. Un perfil desconocido falla por el circuito de recuperación existente, sin sustitución silenciosa. El prompt v2 diferencia antecedentes de hallazgos actuales, explicita contradicciones, respeta correcciones inequívocas y no atribuye sugerencias anteriores de IA al médico.

Para desplegar este cambio, publicar primero el worker compatible con ambos perfiles y después aplicar `202610050001_voice_analysis_v2.sql`. Hasta aplicar esa migración, los nuevos trabajos siguen siendo v1. La migración solo cambia el trigger de creación de trabajos. No requiere regenerar documentos ni cambiar las interfaces clínicas. [Comparación, evidencia y reversión](evidence/voice-analysis-v2/README.md).

**Consulta en inglés (ADR-042).**
- Cada sesión guarda `language` (`es`/`en`) al crearse, según el idioma de la interfaz del médico, y no lo cambia después.
- Las sesiones en inglés usan `voice-consultation.en.v1` para transcripción (`language: "en"`) y análisis (mismo esquema y dominios que v2). El perfil v2 en español no cambia.
- El filtro de posología reconoce español e inglés en cualquier sesión. La nota de omisión y el fundamento inicial («Insufficient information») salen en el idioma de la sesión.
- **Orden de publicación:**
  1. Desplegar primero el worker compatible.
  2. Después aplicar `202611130001`–`202611130004`. Con `202611130003`, los trabajos de sesiones en inglés pasan al perfil nuevo.
- **Pruebas:** `check-voice-i18n.mjs`, `check-voice-language-sql.mjs` y `check-i18n-locale-sql.mjs`. La evaluación paga en inglés (`npm run eval:voice -- --language en`) espera autorización.

Audio/notas pueden contener información identificable. No se agregan datos administrativos de la ficha al prompt; se aporta edad calculada y antecedentes clínicos fechados. El MVP no garantiza diarización ni anonimización del texto hablado. Ver [guardrails](../AI_GUARDRAILS.md).

## Instalación y operación

Migraciones `202609290001` a `202609290013`, además de las históricas que crean la base del esquema. La primera exige consultas vacías y conserva las fichas administrativas de pacientes. No borra datos automáticamente. No hay feature flag ni lectores antiguos activos.

En desarrollo, crear `.env.local` desde `.env.example` y levantar Supabase local. Guardar las claves locales en un archivo privado para las herramientas locales:

```bash
umask 077
supabase status -o json > /tmp/batagris-supabase-status.json
npm run voice:worker
npm run dev
```

El script del worker crea `/tmp/batagris-voice-worker.env` con permisos 600 y configura la URL interna de Edge Functions. `OPENAI_API_KEY` se lee desde `.env.local`. No imprimir ni subir estos archivos.

Solo cuando se decide explícitamente eliminar los fixtures locales:

```bash
node scripts/reset-voice-local.mjs --confirm-fictitious
supabase migration up --local
```

El reset comprueba API/puerto loopback, elimina objetos de audio mediante Storage y trunca pacientes/consultas conservando cuentas y preferencias. Es destructivo para datos clínicos locales. No es un procedimiento de migración remota.

Para un entorno remoto se necesita una operación de despliegue separada: decidir el tratamiento de datos existentes, aplicar migraciones, desplegar `voice-worker` con la configuración de JWT del repositorio, configurar `OPENAI_API_KEY` y `VOICE_WORKER_SECRET` aleatorio de al menos 32 caracteres, y provisionar `voice_worker_config` con URL de la función y el mismo secreto. La tabla solo es accesible a un operador de base. Verificar cron, invocación privada, lectura de audio, finalización y purga. No poner secretos en argumentos de shell ni scripts versionados. El entorno cloud fue actualizado mediante la operación explícita del 29 de septiembre de 2026; ver [evidencia de publicación](evidence/cloud-voice/README.md).

## Pruebas vigentes

- `npm run test:voice`: contrato, cinco colores, rechazo de posología/citas inventadas y worklet de 60 minutos sintéticos.
- `npm run test:voice:profiles`: selección por trabajo, conservación de v1, rechazo de perfiles desconocidos y recuperación del worker.
- `supabase/tests/voice_analysis_profiles.sql`: metadatos de nuevos trabajos, conservación de históricos/reintentos y permisos; requiere la migración v2 y hace rollback.
- `npm run eval:voice`: comparación pagada en OpenAI de ocho casos ficticios fijos contra mini/v1, mini/v2, Sol/v2 low y Sol/v2 medium; no lee pacientes. `VOICE_EVAL_CONFIG` selecciona un perfil y `VOICE_EVAL_OUTPUT` cambia el directorio de evidencia. Los controles automáticos requieren revisión de las respuestas completas.
- `node scripts/generate-voice-contracts.mjs --check`: sincronía Zod/SQL.
- `supabase/tests/voice_consultation.sql`: sesión, RLS, idempotencia, versiones, fuentes e IA tardía.
- `supabase/tests/voice_latest_context.sql`: versiones actuales, correcciones en borrador, conservación de fuentes utilizadas, cancelación, idempotencia y aislamiento por paciente/fecha.
- `supabase/tests/voice_context.sql`: selección por consulta, idempotencia, rechazo de revisiones antiguas, exclusiones, selección vacía, fuentes no disponibles y aislamiento.
- `scripts/check-voice-context-browser.mjs`: pantalla completa en localhost:3121, ficha/detalle durante grabación, fuentes seleccionadas, persistencia, regeneración y móvil. Solo sus fixtures retrasan trabajos para simular el proveedor; no pausa el worker ni consume trabajos ajenos.
- `supabase/tests/voice_resilience.sql`: uploads, límites, leases, vencimiento y cierre con fallos. Ambos SQL hacen rollback.
- `scripts/check-voice-browser.mjs`: aplicación de producción en localhost:3120, Chromium y micrófono sintético; proveedor simulado para controlar fallos. Requiere un entorno local sin otros trabajos; suspende temporalmente la configuración del worker y la restaura.
- `scripts/check-voice-provider.mjs`: API real con nota ficticia fija; no lee pacientes.
- `scripts/check-voice-worker.mjs`: audio de voz sintética ficticia generado para la prueba, transcripción/generación reales y purga final. Requiere worker local y tablas clínicas vacías.

[Evidencia y límites](evidence/voice/README.md). Los scripts de etapas anteriores son históricos y no validan este contrato.
