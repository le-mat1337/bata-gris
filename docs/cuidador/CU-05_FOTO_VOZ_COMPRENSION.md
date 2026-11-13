# CU-05 — Foto, voz de entrada y salida, revisión y comprensión

Plan escrito antes del código, 14/10/2026. Base comprobada: `232d028` sobre `bbecb06`, árbol limpio, sin AGENTS.md aplicable. Alcance autorizado: implementación y pruebas locales en la aplicación y Supabase existentes. La autorización inicial no incluía publicar, migrar Cloud, consumir proveedores pagos ni ejecutar CU-06 o posteriores. Posteriormente el usuario autorizó una tanda externa de hasta cuatro llamadas, una comprobación adicional de foto y, por último, migraciones Cloud, commit y push con el proveedor deshabilitado; sus resultados figuran al final. El traspaso `CU-05_CONTINUIDAD.md` es el punto de partida histórico; este documento fija las decisiones de esta entrega.

## Recorrido y matriz de asistencia

La selección explícita de ficha/círculo de CU-01 precede a cualquier asistencia. Se conserva paciente y hospital visibles. Dictar, interpretar, revisar y guardar son acciones distintas. Las confirmaciones son controles táctiles con texto y nombre accesible; nunca reconocimiento de palabras dentro del relato ni escucha permanente.

| Acción | Entrada y corrección | Escucha y revisión | Persistencia |
|---|---|---|---|
| Incorporar indicaciones | Foto JPEG/PNG, dictado o texto pegado; interpretación solicitada; elementos separados | Texto extraído completo, ambigüedades, cada elemento y sus campos; corregir un campo por dictado o controles | Cada elemento tiene ID estable y revisión propia CU-02. Solo confirmar ese elemento lo comparte. |
| Corregir indicación | Guía por campos; nombre/cantidad/unidad/frecuencia/fuente corregibles sin escribir | Texto recibido separado de propuesta; faltantes, negaciones, cantidades y frecuencia | Versión esperada CU-02; origen familiar y procedencia de asistencia aparte |
| Organizar | Guía por los controles de CU-03; selección táctil de modalidad y ocasiones; dictado de momentos y fechas conocidas | Pauta recibida, organización elegida, inicio, fin, zona y vista previa real | Confirmación CU-03; nunca activación automática |
| Declarar resultado | Desde una ocasión concreta; elección táctil realizada/no realizada/retirada, fecha y nota dictable | Paciente, indicación, ocasión/fecha/zona, pauta y declaración | Programación + key + versiones esperadas CU-03 |
| Novedades/preguntas | Dictado de texto/corrección/motivo; categorías y precisión táctiles; fecha desconocida por defecto | Relato literal, categoría, fecha, resolución declarada y vínculos | CU-04, autor real e historia; revisión previa a guardar |
| Preparar consulta | Período mediante controles grandes y guía; fechas personalizadas asistidas | Fechas inclusivas concretas; selección de notas/preguntas; documento auténtico por secciones | Preparar, guardar versión y compartir siguen separados |
| Información guardada | Sin reinterpretación | Indicaciones/faltantes, ocasiones/resultados, diario, versiones del resumen, resultados de operaciones | Mismo alcance que la vista autorizada; sin ampliación médica |

No se implementa entrada general «ya le di la pastilla»: la persona elige la ocasión concreta antes de dictar. Así no se adivina medicamento ni se marcan varias ocasiones. Ninguna nota declara cumplimiento. No hay inferencia clínica, diagnóstico, gravedad, urgencia, causalidad ni recomendación terapéutica.

## Correspondencia con las fuentes

Se leyeron el PDF local (dos páginas: contexto de prototipo separado, cifrado y persistencia local históricos) y HTML/CSS/JS relevantes, incluidas redefiniciones. El PDF no acredita la seguridad del nuevo módulo. El original usa `SpeechRecognition`/`webkitSpeechRecognition` en `iniciarDictado` e `iaIntakeToggleMic`. No contiene implementación de `speechSynthesis`: sus micrófonos no prueban salida hablada.

| Referencia HTML | Adaptación CU-05 |
|---|---|
| `mcModoActual`, `mcAplicar`, `mcSetModo`, formularios voz/manual | Opciones visibles de entrada; inicio explícito por botón, sin recordar un estado de micrófono activo |
| `fiArchivoElegido`, `mailIndicacionesRenderRevision` | Previsualización real de foto, extraer por acción explícita, lista revisable, separación/exclusión sin descartar silenciosamente texto |
| `iniciarDictado`, `iaIntakeToggleMic` | Captura controlada por la app y transcripción de cuidado, separada de voice.v1 |
| `fsVozToggle`, `faVozToggle` | Dictado fiel para categorías CU-04; sin sugerir intensidad ni hacer análisis clínico |
| `habVozToggle`, `agenteHabitoInterpretarVoz` | Asistencia dentro de una ocasión identificada, nunca marcas automáticas |
| `separarEnItems`, `habitosCrearDesdeTexto` | Propuestas de elementos revisadas; no dividir decimales por comas ni crear seguimiento automáticamente |
| `agenteVerificarInterpretacion` | Sin segunda IA presentada como validación. Errores/ilegibilidad explícitos y revisión humana obligatoria |
| `aplicarLexicoRegionalEnPantalla` | Catálogo de mensajes propios; no recorrer ni reescribir texto clínico del DOM |
| Diario, resumen, selector y navegación | Se extienden CU-01 a CU-04; DM Sans/Syne locales, lavanda, tarjetas, acordeones, modales, lateral de 104 px y barra inferior |

El runner de referencia bloqueó red, WebSocket, reconocimiento nativo, micrófono real y síntesis antes del primer script; los dobles serán identificables. Se recorren estados equivalentes a 320/390/1440. Evidencia exclusivamente en `evidence/cu-05/`. No copiar planes comerciales, localStorage de salud, fechas inventadas ni éxito previo al recibo.

## Mecanismos y proveedores concretos

1. **Captura:** `getUserMedia` + AudioContext/AudioWorklet existente de 16 kHz mono; reutilizar solamente codificación WAV y procesador técnico, nunca APIs, cola ni permisos clínicos. Dictados de hasta 60 segundos y 1.92 MB PCM más cabecera. Audio completo en memoria. Terminar captura libera pistas antes de enviar; enviar a transcribir exige otra acción explícita. Silencio/archivo vacío/inválido se rechazan; no promete recuperar bytes no conservados.
2. **Transcripción:** adaptador servidor OpenAI `/v1/audio/transcriptions`, `gpt-4o-mini-transcribe-2025-12-15`, idioma `es`. No diarización, no identificación del hablante, sin contexto de historia/ficha. Respuesta de texto acotada a 8.000 caracteres. Nunca Web Speech Recognition en producto: su soporte y su proveedor son variables.
3. **Foto y estructuración:** OpenAI Responses, modelo fijo `gpt-4.1-mini-2025-04-14`, `store:false`, JSON Schema estricto, prompt `care-assist.v1.1` tras la comprobación externa. Sin herramientas, búsquedas ni URLs de imágenes del modelo. Enviar únicamente imagen normalizada o texto explícitamente seleccionado. Hasta 12 elementos, texto extraído y zonas ilegibles; si excede límites se rechaza íntegro, no truncamiento silencioso. La estructuración utiliza CU-02; datos no expresados permanecen null. Un texto no representable fielmente se conserva como indicación general con advertencia.
4. **Escucha:** síntesis del navegador, seleccionando solamente voces españolas que el navegador declara locales (`localService`). Preferencia exacta y fallback español visible; ausencia de voz compatible muestra indisponibilidad y mantiene texto/controles. No afirmar funcionamiento sin conexión garantizado por esa propiedad. No se envían resúmenes a OpenAI para leerlos. Fragmentos cortos completos, por sección/campo, con detener, pausar/continuar, repetir, anterior/siguiente y velocidad. El resumen usa directamente `summarySections`, sin recalcular ni reformular nada.

Documentación oficial consultada: [transcripción](https://developers.openai.com/api/docs/guides/speech-to-text), [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [GPT-4.1 mini](https://developers.openai.com/api/docs/models/gpt-4.1-mini), [datos](https://developers.openai.com/api/docs/guides/your-data), [SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition), [localService](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService), [AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet). La documentación no prueba disponibilidad o calidad en esta cuenta/dispositivo. Las fuentes de precios y las limitaciones comprobadas están en [PROVEEDORES.md](evidence/cu-05/PROVEEDORES.md); no se consume la API durante pruebas locales.

## Contratos, procedencia y compatibilidad

Nuevo dominio `care-assist.v1` en `lib/care/assistance*`, separado de `voice.v1`. Contexto estricto: círculo autorizado por ruta, actor obtenido de sesión, ID del formulario/borrador, revisión del borrador, campo y operación. Imagen/transcripción/estructura devuelven propuesta; ningún procesador puede crear indicaciones, resultados ni publicaciones.

No cambiar el shape de las revisiones CU-02 embebidas en programaciones/resúmenes. `origin=manual_family` permanece. Procedencia en tabla complementaria inmutable, ligada a entidad/revisión y actor real que confirmó: canal, operación, versión del procesador/prompt, propuesta seleccionada y corrección final. Rótulos: «Carga familiar asistida por voz/foto/texto» frente a «Carga familiar manual». Ninguno significa confirmación profesional (CU-07).

El texto original de una transcripción y la extracción completa permanecen temporales privados. Al confirmar se conserva solamente la propuesta/fragmento correspondiente a ese registro y sus correcciones; no se incorpora el resto de elementos excluidos. El audio siempre se descarta. La foto se descarta por defecto; opcionalmente se selecciona expresamente como respaldo CU-02 de un elemento. Ese respaldo conserva el original exacto, bajo sus permisos y duración históricos, vinculado a la revisión. Varios registros requieren respaldos independientes; no se abren referencias entre registros. PDF continúa como respaldo CU-02, sin extracción anunciada.

Lectura de procedencia solo para miembros vigentes del círculo, sin originales/transcripciones o metadatos internos en la proyección médica CU-04. Los snapshots históricos siguen legibles e inmutables. Generador nuevo y migraciones nuevas; no modificar migraciones publicadas.

## Servidor, permisos y retención

Rutas específicas `/api/care/circles/[circleId]/assistance`, bajo sesión, origen y cuerpo acotados; resultado, cancelación e incorporación revalidan permiso. Todas las respuestas privadas no-store. Las operaciones se reservan en Postgres con actor/círculo/contexto/hash/estado. Un mismo ID con otro cuerpo falla; un reintento idéntico consulta su resultado, nunca repite consumo automáticamente. Una operación en ejecución ocupa un único cupo por cuenta; máximo 30 por hora y 120 por día. Timeout total del proveedor: 45 s; cero reintentos automáticos. Error o timeout requiere una nueva acción explícita, con aviso de que podría haberse consumido el pedido previo.

Excepción mínima y documentada de servidor: el procesador síncrono usa service role solo para reservar/completar una operación de asistencia de un actor previamente autenticado. RPC acotadas comprueban membresía/hospital/cuenta y lease opaco; no hay endpoint general de lectura privilegiada ni acceso a consultas. No hay cola médica reutilizada. La entrega del resultado y guardado usan sesión ordinaria. Una finalización después de revocación descarta resultado; no guarda nada compartido. El ámbito de administrador de la app no concede lectura.

Originales binarios nunca persisten en la asistencia: tránsito y memoria de la petición. Resultados temporales privados del autor vencen a los 30 minutos. Cron cada minuto elimina físicamente JSON de resultados vencidos/cancelados; quedan recibos técnicos sin salud para idempotencia y límites. Vencimiento de acceso no depende del cron; su instalación/ejecución se verifican. Backups/WAL no equivalen a purga instantánea; `store:false` no equivale a retención cero del proveedor. No se resuelve la purga global pendiente de respaldos CU-02.

Imagen: JPEG/PNG hasta 3 MiB y 24 megapíxeles, validar firma y decodificar con sharp, orientación EXIF aplicada para el procesador, salida PNG sin metadatos y sin reducir resolución silenciosamente. Fotos HEIC/HEIF/WebP u otros formatos requieren convertir/exportar JPEG/PNG; no aceptar solo por extensión. Mostrar preview, reemplazar/descartar, advertencia sobre legibilidad. El modelo no puede solicitar descarga de una URL. Audio: WAV PCM mono 16 kHz, cabecera/longitud/duración y energía comprobadas en servidor.

Ningún log contiene cuerpos, salud, nombres de archivo, transcripciones o respuestas del proveedor. Sin salud en localStorage/sessionStorage/IndexedDB/caché offline. Object URLs y colas de voz se revocan al cerrar/cambiar contexto.

## Revisión, errores y concurrencia

Estados visibles: preparado, permiso solicitado, capturando, captura detenida, procesando, borrador disponible, revisión, guardando, guardado comprobado, cancelado, error, incierto, vencido. Interpretado no significa guardado; guardado no significa compartido con médico; compartido no significa leído.

Cada campo se puede escuchar, dictar de nuevo y aplicar explícitamente. Una respuesta solo se aplica si coinciden círculo/cuenta/formulario/revisión/campo y la edición sigue vigente. Editar, reemplazar, cancelar o cerrar invalida las respuestas anteriores. Una confirmación se invalida al modificar contenido. Datos clínicos se presentan como texto inerte; una frase «confirmar/guardar» no tiene efecto operativo.

El lote mantiene el texto completo y todos sus elementos hasta terminar. Se permite excluir, añadir para corregir separación y combinar elementos pendientes, con revisión nuevamente requerida. Cada elemento se confirma/guarda de forma independiente mediante CU-02; los ya guardados quedan identificados y no se vuelven a enviar. Ante falla parcial se conserva el resto en memoria. Cada envío conserva operación/ID/versión y usa recibo CU-02 para reconciliar respuesta perdida. Al salir se advierte que los elementos sin guardar se descartan; nada se guarda al cerrar.

La incorporación y la procedencia se escriben en una transacción mediante wrapper de los comandos CU-02/CU-03/CU-04, con el mismo control de versiones. No se inventa otra recurrencia. Conflicto exige comparar/cargar explícitamente; no sobrescribe por interpretación. Sondeo exitoso mantiene formularios/foco. Permiso incierto detiene captura/lectura y bloquea contenido; revocación/cuenta/paciente/logout descartan contexto. Pestaña oculta detiene asistencia y no reanuda sola.

Un coordinador de audio impide captura y lectura simultáneas. Empezar una cancela la otra; iniciar dictado exige pulsación, nunca eco. Escuchar errores/resultados requiere acción explícita y reproduce el mensaje real. No se leen contraseñas, tokens ni datos administrativos adicionales.

## Idioma y accesibilidad

Variantes iniciales: es-AR (voseo, base), es-MX (tuteo), es-ES (tuteo); fallback es-AR para preferencias desconocidas. Desde ADR-042 (13/11/2026) la interfaz también puede estar en inglés: el idioma efectivo de la asistencia pasa a en-US y la variante española elegida se conserva para cuando la cuenta vuelve al español (`care_assist_preferences.variant`). Preferencia explícita de la cuenta, guardada en Supabase bajo sesión propia; no depende del paciente, DNI, hospital ni zona horaria de la pauta. Velocidad en memoria; no almacenar salud ni voz generada.

Catálogo de mensajes propios de asistencia, fechas leídas por calendario e idioma pedido al mecanismo. No sustituciones globales, traducción de texto recibido ni cambios de unidades/cantidades. Los números/negaciones se escuchan fielmente y se revisan. Fechas relativas solo por control acotado: reloj del servidor fresco + zona explícita, se presenta fecha absoluta y se requiere aplicar antes de guardar. «No sé cuándo empezó» conserva desconocido; no resolver a hoy. Fechas de seguimiento y fuentes usan funciones y validaciones existentes.

Controles >=44 px, etiquetas visibles, teclado/foco/lector accesible, estado además de color. El lector informa sección y parte; no anuncia lectura completa al terminar solo una parte. Texto íntegro sigue accesible. Evitar aria-live de salud durante síntesis. Manual y controles táctiles siguen disponibles ante fallas.

## Secuencia de ejecución y pruebas

1. Registrar este plan; completar contraste/runner aislado y evidencia de referencia.
2. Implementar contratos/procesador real configurable, almacenamiento temporal/procedencia/preferencias, migraciones aditivas y SQL.
3. Implementar coordinador de audio, capturador breve, lector y guía de campos; integrar foto/lotes en CU-02 y asistencia en CU-03/CU-04.
4. Aplicar únicamente migraciones nuevas a Postgres local 55322, sin reset. Build/servidor con runner de cuidado, puerto 3125.
5. Pruebas con Auth/Postgres/Storage reales y fixtures ficticias. Dobles de proveedor exclusivamente en harness de prueba local, señalizados en UI y con salida remota bloqueada. Runner normal mantiene claves pagas vacías y no fabrica respuestas si falta configuración.
6. Contratos/generadores, SQL, límites/formatos/negaciones/decimales/inyección, lote y corrección, segunda cuenta, versión esperada/idempotencia/respuesta perdida, revocación/JWT, tardíos/cancelación/edición/logout, retención, permisos directos API/RPC/Storage; idioma alternativo y fallback, teclado/axe y 320/390/1440.
7. Lint, build/TypeScript, regresiones apropiadas CU-01 a CU-04, voice.v1 sin evaluaciones pagas, hospitales/agenda. Redirigir todas las evidencias nuevas a CU-05.
8. Actualizar estado/índices/guardrails/privacidad, recorridos, comprobaciones reales frente a simuladas y pendientes de activación/publicación.

No afirmar prueba física/Safari/lector de pantalla ni reconocimiento/reproducción reales a partir de Chromium emulado o dobles. Evaluar navegadores instalados y registrar versiones. La validación de integración paga queda pendiente de autorización específica: fixture sin personas reales, número de peticiones y tope de costo definidos antes de pedirla, después de completar lo independiente.

## Activación y exclusiones

Configurar explícitamente `CARE_ASSIST_ENABLED=1` y `CARE_OPENAI_API_KEY` de servidor. No heredar `OPENAI_API_KEY` clínica. Sin configuración, asistencia remota informa indisponibilidad y mantiene carga manual/escucha local. Antes de habilitar: migraciones/cron, proveedor y presupuesto autorizados, prueba ficticia real, compatibilidad/dispositivo y tratamiento de datos revisados. La publicación posterior fue autorizada y se documenta por separado; no activa el proveedor.

Fuera: recordatorios/notificaciones CU-06, publicaciones clínicas CU-07, responsables CU-08, bienestar CU-09, gastos/trámites/comunidad/planes, cambios de agenda, aplicación nativa, chat/atención humana, escucha permanente, diagnóstico/alertas/recomendaciones, resumen generativo y servicios/cuentas del HTML. No se altera voice.v1 ni se le agregan prompts de cuidado.

## Resultado de esta ejecución local

Plan ejecutado con código, integración, contratos, dos migraciones aditivas, Auth/Postgres locales y evidencia propia. [Entrega, recorridos y límites](evidence/cu-05/README.md), [contratos efectivos](evidence/cu-05/CONTRATOS.md), [comparación visual](evidence/cu-05/CORRESPONDENCIA.md). En ese corte local todavía no se habían aplicado migraciones Cloud ni hecho push/despliegue; la [publicación posterior autorizada](evidence/cu-05/PUBLICACION.md) registra ambos. Las suites locales no consumieron OpenAI ni usaron cuentas reales. Dos tandas externas posteriores, expresamente autorizadas, sí consumieron cinco llamadas con datos ficticios (cuatro más una).

La captura se comprobó con AudioWorklet real y un dispositivo falso de Chromium; transcripción, extracción y síntesis usan dobles explícitos en pruebas. Chromium 152 Linux no ofreció voces locales nativas. Por eso no se presenta como voz real de punta a punta. Las pruebas externas posteriores fueron autorizadas y ejecutadas fuera de las suites automáticas. [Hallazgos y correcciones](evidence/cu-05/PRUEBA_EXTERNA.md): cuatro respuestas de imagen no aceptables y una transcripción real de audio sintético con una omisión de nombre. Se restringió el esquema del proveedor y se rechaza texto corrupto sin repararlo; contratos persistidos intactos. La llamada adicional confirmó ese rechazo seguro, pero la calidad de foto sigue sin aceptación. Ambos cupos están agotados; no se hicieron nuevas llamadas ni se activó el proveedor en la aplicación.

Adaptaciones verificadas: controles de 44 px y ancho corregido a 320; revalidación antes de abrir el micrófono; un lector nuevo no etiqueta contenedores genéricos como campos, preservando selectores accesibles; procedencia de resultados filtrada por ocasión. El orden de teclado incluye el nuevo acordeón de asistencia. Los mensajes propios de asistencia cambian a tuteo en es-MX/es-ES; textos originales permanecen idénticos.

La prueba de cancelación temprana corrigió un 404 de operación todavía no reservada que se interpretaba como pérdida de permiso del círculo. La respuesta tardía queda invalidada sin cerrar el formulario. La cancelación confirmada elimina el resultado; si no llega al servidor, rige su vencimiento y limpieza. El SDK de cuidado fuerza `logLevel:off`, incluso con `OPENAI_LOG=debug` heredado; esa combinación está probada sin emitir contenido.

CU-06 a CU-09 siguen fuera de esta implementación. El usuario autorizó posteriormente migraciones, commit y push de CU-05 con estos límites: [publicación](evidence/cu-05/PUBLICACION.md). Se conserva pendiente la aceptación de foto y voz física; el proveedor no se activa por publicar. El [traspaso CU-06](CU-06_CONTINUIDAD.md) deja preparado el siguiente segmento. El traspaso anterior conserva su valor histórico y no modifica estos límites.
