# Seguridad clínica del MVP

La asistencia familiar CU-05 tiene su código publicado y el proveedor remoto deshabilitado; foto y voz física conservan pendientes de aceptación. Extraer o transcribir no valida una indicación ni autoriza organizarla, marcar cumplimiento o compartirla. Revisión expresa de paciente, texto recibido, negaciones, cantidad/unidad, pauta, fuente y faltantes; cada elemento del lote se confirma por separado. No reconstruir recetas ilegibles ni modificar tratamiento. El origen continúa siendo familiar y la procedencia identifica ayuda por foto/voz/texto; la entrega profesional publicada CU-07 conserva su procedencia separada.

La lectura es fiel y segmentada: explicación del producto separada del contenido recibido. No simplificación terapéutica ni resumen alternativo. Fecha desconocida permanece desconocida; fechas relativas muestran referencia de servidor, zona y fecha absoluta para confirmar. Los resultados se declaran desde una ocasión concreta y conservan CU-03; un relato no implica cumplimiento. La comprobación local de CU-05 usa proveedores y síntesis simulados, no acredita reconocimiento clínico ni voz real en dispositivo. [Alcance y evidencia](cuidador/evidence/cu-05/README.md).

BataGris prepara un documento de consulta desde audio y antecedentes. El profesional revisa y edita el resultado completo antes de **Finalizar consulta**. Guardar no convierte una hipótesis presuntiva en diagnóstico confirmado. El registro manual sigue disponible si no hay micrófono, audio recuperable o generación exitosa.

La prioridad es una aproximación de cinco niveles inspirada en Manchester: 1 rojo/inmediata, 2 naranja/muy urgente, 3 amarillo/urgente, 4 verde/menos urgente, 5 azul/no urgente. También admite información insuficiente. No implementa discriminadores, certificación ni el protocolo Manchester formal. Los tiempos de referencia se muestran solo en ayuda y no indican cuánto puede esperar un paciente.

No informado no significa negado. Los antecedentes históricos deben conservar procedencia y no convertirse en hallazgos actuales. La transcripción puede equivocarse en negaciones, números, unidades o hablantes; el médico debe revisar estos elementos. El sistema no garantiza diarización.

Las opciones farmacológicas son orientativas, sin posología generada, con fuentes oficiales verificables y condicionadas a datos suficientes. Las indicaciones expresadas por el médico se registran separadamente. Un filtro de texto no constituye validación farmacológica.

Las correcciones conservan versiones anteriores del documento confirmado. Un conflicto de pestañas conserva el texto local y solicita cargar explícitamente la versión guardada. La pérdida de una respuesta no duplica una operación.

Las pruebas técnicas utilizan pacientes ficticios y no validan decisiones médicas. Desde el piloto (ADR-034) profesionales invitados cargan pacientes reales; esa evaluación de transcripción, atribución, urgencia, recomendaciones y comportamiento con datos incompletos sigue pendiente, y toda salida de IA requiere validación médica. Ver [guardrails](AI_GUARDRAILS.md), [privacidad](SECURITY_AND_PRIVACY.md) y [evidencia](ux/evidence/voice/README.md).

## Indicaciones compartidas de cuidado — CU-02

La carga de pacientes/cuidadores es manual y declarada. Revisarla confirma que representa lo recibido, no que el tratamiento sea correcto ni que lo haya validado un profesional dentro de BataGris. El nombre profesional es texto declarado; fecha de carga no sustituye fecha de indicación. Suspensión, reanudación y archivo registran lo informado y no recomiendan cambiar un tratamiento.

Datos desconocidos permanecen desconocidos: «dos veces por día» no significa «cada 12 horas», «mañana y noche» no asigna horas y una pauta condicional no genera incumplimientos. Una revisión puede conservar información incompleta. CU-02 no programa ocasiones ni genera recomendaciones. Texto/fuente, datos estructurados, autoría/revisión y estado se mantienen separados, con historia protegida. [Plan, pruebas y límites](cuidador/CU-02_INDICACIONES.md).

## Seguimiento — CU-03

CU-03 distingue indicación recibida, organización familiar, ocasión prevista y declaración de resultado. Realizada/no realizada no son comprobación física ni validación clínica; sin registro no significa no realizada. No se inventan horas para momentos ni recurrencias a partir de texto. Frecuencias estructuradas se conservan, duración finita no se extiende por suspensión y condiciones no informadas no generan obligaciones. Las correcciones preservan versiones/autoría y el pasado de CU-02; los indicadores explicitan período y denominador y no se llaman adherencia clínica. Sin recordatorios ni recomendaciones para compensar dosis. [Plan y evidencia](cuidador/CU-03_SEGUIMIENTO.md); [publicación autorizada](cuidador/evidence/cu-03/PUBLICACION.md).

## Novedades y resúmenes — CU-04 publicado

Los relatos, preguntas y estados de resolución son declaraciones del círculo. La fecha del hecho, la escritura y la corrección conservan significados distintos; desconocer una fecha no la convierte en hoy. «Sin novedades registradas» no significa ausencia de síntomas. Notas y marcas contradictorias conservan sus fuentes, sin inferir diagnóstico, gravedad, urgencia, causalidad ni recomendaciones.

El resumen determinista conserva versiones CU-02/CU-03 y fechas inclusivas por calendario local de cada programación. Suma ocasiones, separa sin registro/pendientes/canceladas y excluye canceladas y condiciones no declaradas del denominador. Una indicación sin organización no es incumplimiento. Pantalla, texto y PDF identifican aportes de pacientes/cuidadores; ninguna publicación acredita revisión profesional, modifica consultas confirmadas ni entra en `voice.v1`. [Plan, límites y pruebas](cuidador/CU-04_NOVEDADES_RESUMEN.md).

## Recordatorios personales — CU-06

Un aviso deriva de una ocasión CU-03 y una elección personal revisada. Hora personal de aviso no es hora indicada por un profesional. No se infieren frecuencias, condiciones, calendarios preventivos ni obligaciones clínicas. Abrir, cerrar, recibir, no recibir o fallar no escribe declaraciones ni prueba cumplimiento. `done`, `not_done` y retirada conservan significado/historia; CU-04 mantiene el mismo denominador. Sin consejos para tomar, repetir, suspender o compensar dosis, alarmas clínicas, insistencia ni escalamiento al médico. Canal no puntual ni garantizado. [Plan y límites](cuidador/CU-06_RECORDATORIOS.md).

## CU-07 · alcance de una entrega

Confirmar una consulta, publicar una selección, incorporar al cuidado y declarar un resultado son acciones distintas. Se conservan los textos profesionales completos, condiciones, negaciones y unidades; no se infieren dosis, fechas o frecuencias. Opciones farmacológicas de IA y contenido no seleccionado quedan fuera. La incorporación usa una indicación general protegida, con organización familiar explícita CU-03; alarmas solo condicionales y seguimiento sin reserva real de agenda. Una nota, suspensión o archivo familiar no se presenta como decisión médica nueva.

Retirar contenido compartido no indica suspender clínicamente medicación. Sí invalida la fuente para nuevas organizaciones y avisos; se conserva historia y se pide revisión. Los resúmenes nuevos identifican fuentes profesionales y aportes familiares, pero permanecen documentos del círculo sin confirmación clínica. [Plan efectivo CU-07](cuidador/CU-07_ENTREGA_MEDICA.md).

## CU-08 · responsabilidades y relevos

Proponer no significa aceptar; aceptar coordina una organización desde su vigencia y no acredita lectura completa ni cumplimiento. Se conserva por separado quién aceptó y quién registró una declaración, sin inferir quién realizó físicamente la acción. Una ocasión sin registro no demuestra incumplimiento de la persona responsable. Asumir o relevar no altera pauta, ocasiones, resultados, denominadores ni preferencias personales de avisos.

El responsable continúa mientras espera el relevo, hasta su límite vigente; la aceptación produce el cambio atómico. Renuncia, baja de acceso o invalidación de fuente dejan explícita la falta de responsable operativo, sin sustitución automática, evaluación familiar ni recomendación terapéutica. Días sin hora muestran tramos parciales, y las condicionales no generan obligaciones periódicas. Compromisos e historia no se incorporan automáticamente al resumen médico. [Plan y alcance local](cuidador/CU-08_RESPONSABILIDADES_RELEVOS.md).

## CU-09 · reflexión personal privada

El bienestar personal ([plan](cuidador/CU-09_BIENESTAR_PRIVADO.md)) registra declaraciones de sueño, ánimo, tiempo propio y sobrecarga percibida, más actividad opcional y notas. «Agotada/o» o «no daba más» no son diagnósticos. Cuatro respuestas sin preselección, actividad opcional y días sin registro explícitos; ausencia no significa falta de malestar, incumplimiento ni abandono. Indicador descriptivo N de 7 fechas reales, sin score, riesgo, burnout, semáforo, comparación familiar o causalidad.

No genera antecedentes clínicos, resultados de cuidado, cambios de responsables, alertas, derivaciones ni atención humana. Las notas del paciente que se cuida a sí mismo también permanecen personales. No se comparten con médico/círculo ni entran a resúmenes/PDF/prompts. Escuchar no confirma/guarda; dictado privado indisponible. El cierre local CU-00–09 no resuelve aceptación externa de foto/voz CU-05 o notificaciones CU-06 ni valida clínicamente el producto.

## Lo del día y check-in semanal — CU-14 y CU-15

«Tu día de hoy» (CU-14, ADR-037) cuenta lo que se tilda en «N cosas para hoy · M hechas». «M hechas» cuenta registros, no cumplimiento. La medicación no pasa al día siguiente: una dosis de ayer no se toma hoy.

El puntaje del check-in semanal (CU-15, ADR-038) es orientativo y sobre la cuidadora. No mide su salud, no evalúa cómo cuida, no se compara con otras personas, no la procesa la IA y no se informa a nadie. El aviso se muestra en el formulario, el resultado y el historial. El consejo es una regla fija, sin IA. Ante una semana muy pesada se recomienda hablar con alguien de confianza o con el médico de cabecera, y se ofrecen los recursos de apoyo del país con las mismas reglas que la escala de sobrecarga. Las enfermedades crónicas que declara la cuidadora no confirman nada ni pasan a una ficha clínica.

## Escala de sobrecarga del cuidador — CU-10

Desde CU-11 los 22 ítems usan el texto oficial de la versión española (Martín y otros, 1996), con la licencia que confirmó la CEO el 26/10/2026. Los diagnósticos de una persona cargada por la familia (CU-11) son declarados por la familia: no confirman nada ni pasan a una ficha clínica.


La escala de sobrecarga (Zarit, 22 ítems de 0 a 4) es orientativa y no reemplaza una evaluación profesional; ese aviso se muestra en la introducción, el resultado y el historial. No diagnostica, no se informa al médico ni entra en resúmenes, y no la procesa la IA. El servidor calcula total y nivel con los cortes configurados; el perfil activo es la validación española (Martín y otros, 1996), citada en el resultado. Hay que confirmar los cortes en la publicación original antes de usarla con personas reales, y los textos oficiales de los ítems se cargan cuando llegue la licencia.

El lenguaje no culpa ni alarma. Ante sobrecarga intensa se recomienda hablar con un profesional de salud y se ofrecen recursos de apoyo del país de la persona: solo líneas con fuente verificada y el número de emergencias. Si el país no tiene datos cargados, se muestra un texto general sin inventar teléfonos. Bata Gris no ofrece atención humana ni deriva. [Plan y límites](cuidador/CU-10_FEEDBACK_CEO.md).


## Interfaz y consulta en inglés — ADR-042 (implementación local)

- **Lo guardado no se traduce.** Cada consulta por voz guarda su idioma al iniciarse (`voice_sessions.language`, tomado del idioma de la interfaz del médico) y no lo cambia después. Transcripción, documento y rótulos del PDF siguen ese idioma; un documento confirmado nunca se retraduce.
- **Prioridad orientativa en inglés, con texto exacto:** 1 Immediate, 2 Very urgent, 3 Urgent, 4 Less urgent, 5 Non-urgent, o «Insufficient information».
  - Sigue siendo «Suggested priority» y «Not a formal Manchester triage».
  - «Less urgent» y no el «Standard» de Manchester, para no sugerir triage formal. Lo confirma el responsable clínico antes del lanzamiento.
- **Posología.** El filtro que quita opciones farmacológicas con dosis, frecuencia, vía o duración reconoce patrones en español **y** en inglés en cualquier consulta. La nota que avisa la omisión sale en el idioma de la consulta.
- **Diagnósticos.** Los propuestos por la IA siguen siendo presuntivos: «Presumptive». Solo el médico los pasa a «Confirmed» o «Ruled out».
- **Escala de sobrecarga.** Por decisión del usuario del 13/11/2026, en inglés los 22 ítems y sus opciones son una **traducción propia** de Bata Gris de la versión española con licencia (Martín y otros, 1996). No es la Zarit Burden Interview oficial en inglés ni está validada en inglés. Por eso usa los cortes españoles (`es_martin_1996`), y la pantalla avisa que es una traducción propia y que el resultado es solo orientativo. Si llega la versión oficial en inglés con licencia, se reemplaza `zarit_items.en.json` y se usan los cortes de la versión original.
- **Sin evaluación clínica todavía.** El perfil de IA en inglés tiene pruebas locales sin proveedor; falta la evaluación paga y su revisión clínica antes de usarlo con personas reales.
- **Lenguaje.** El inglés respeta los mismos matices (C-06, C-08, C-09, C-11). Las reglas están en el [glosario](i18n/glosario.md) y la [guía de estilo](i18n/guia-estilo-en.md). La revisión independiente de nivel nativo queda en la [evidencia](i18n/evidence/README.md).
