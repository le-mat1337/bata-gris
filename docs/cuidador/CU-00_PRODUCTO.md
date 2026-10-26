# CU-00 Definición del módulo de cuidado

Estado: especificación cerrada para preparar CU-01; sin implementación del módulo. Fecha: 13 de octubre de 2026. Base de código contrastada: `956b990`.

BataGris Cuidador organiza lo que ocurre entre consultas: conservar lo indicado por un profesional, convertir pautas explícitas en acciones, registrar lo ocurrido y preparar información útil para el próximo encuentro. El paciente puede realizar su propio cuidado o compartirlo con personas autorizadas. Cada cuidador mantiene además un ámbito personal de bienestar.

## Fuentes y alcance

| Fuente | Qué establece |
|---|---|
| Prioridades y flujo aportados por la CEO en esta sesión | Continuidad primero; círculo y bienestar después; carga inicial por foto, texto o voz; recordatorios según pauta; resumen entre consultas. |
| Decisiones del usuario del 13 de octubre | Integración en el proyecto actual; invitación a ficha existente; administración gestiona acceso; pacientes y cuidadores con cuenta; carga familiar utilizable tras revisión. |
| `cuidador.html`, archivo local entregado | Referencia principal y obligatoria de UI/UX: apariencia, pantallas, navegación, formularios e interacciones que se reproducirán por segmentos. Sus defectos no son requisitos a reproducir. |
| `Bata_Gris_resumen.pdf`, fechado el 12 de octubre | Descripción de la CEO del despliegue separado, Supabase, función de IA y límites de seguridad. No acredita por sí solo permisos o sincronización de cada recorrido. |
| [README vigente](../../README.md), [contrato de voz](../ux/VOICE_CONSULTATION.md), rutas y migraciones | Comportamiento médico a preservar. Los contratos y tablas de continuidad de etapas anteriores son antecedentes, no una integración activa. |

Las fuentes locales se entregaron como `el HTML de referencia de la CEO` y `/home/mat/Work/Bata_Gris_resumen.pdf`. No se incorporan al repositorio porque el HTML contiene configuración y datos que no corresponden a esta nueva implementación. Los documentos no sustituyen la consulta directa del HTML al implementar la interfaz. Si el archivo no está disponible en una sesión, debe recuperarse antes de cerrar la fidelidad de UI/UX.

## Prioridades

La primera prioridad comprende identidad del paciente y permisos, procedencia de indicaciones, recordatorios, registro del cuidado y resumen entre consultas. La segunda comprende el círculo, distribución de responsabilidades, novedades compartidas y bienestar privado.

La IA es una ayuda para incorporar y comprender información. El recorrido manual debe poder conservar y organizar una indicación aunque no haya un resultado de IA disponible. La aplicación no agrega por su cuenta una pauta que el profesional no expresó.

## Actores y relaciones

| Concepto | Definición |
|---|---|
| Cuenta | Identidad autenticada de una persona en el Supabase Auth actual. No equivale a una ficha clínica. |
| Paciente | Ficha existente de BataGris, identificada por ID y perteneciente a un hospital. No se vincula por coincidencia de nombre o documento. |
| Acceso como paciente | Vínculo entre una cuenta y su propia ficha, habilitado por administración tras comprobar la correspondencia. |
| Acceso como cuidador | Vínculo entre una cuenta y la persona cuyo cuidado acompaña. El parentesco describe la relación; no concede permisos por sí solo. |
| Círculo | Espacio compartido de cuidado de una ficha de paciente. No representa una segunda ficha clínica ni una familia entera. |
| Miembro | Cuenta con un vínculo autorizado y no revocado a ese círculo. Crear un contacto no crea una membresía. |
| Profesional | Cuenta médica existente. Confirma documentos clínicos mediante `voice.v1`; nombrarlo en una carga familiar no demuestra su autoría. |
| Administración | Gestiona cuentas y vínculos. Este nuevo módulo no le concede lectura del tratamiento, diario o bienestar. |
| Secretaría | Conserva su ámbito administrativo y agenda. No recibe gestión de vínculos ni contenido del cuidado por este incremento. |

Una cuenta puede ser paciente en un círculo y cuidadora en otros. Puede tener vínculos con fichas de distintos hospitales si administración los habilita expresamente; esto no la incorpora al personal de esos hospitales. Dos fichas de una misma persona siguen separadas hasta una decisión específica de vinculación: CU-01 no introduce identidad clínica global ni fusiones.

El espacio lógico de cuidado es único por ficha. Una cuenta tiene un solo vínculo activo por círculo, como paciente o cuidador. CU-01 permite un único acceso activo como paciente titular por ficha; varias personas pueden tener acceso como cuidadoras. Estos son valores de diseño para evitar identidades ambiguas, no reglas de representación legal.

## Autorización y privacidad

Solo administración crea invitaciones y revoca accesos en la primera versión. Pacientes y cuidadores no pueden agregar colaboradores por sí mismos, y un médico no hereda esa facultad de su rol clínico. **Actualización del 26/10/2026 ([ADR-029](../DECISIONS.md), [CU-10](CU-10_FEEDBACK_CEO.md)):** un integrante del círculo puede invitar a familiares como cuidadores y un cuidador/a puede dejar de acompañar; el médico sigue sin esa facultad. **Desde CU-11 ([ADR-031](../DECISIONS.md)):** una cuenta de cuidado también puede cargar por su cuenta a una persona sin hospital (círculo personal) y queda como su cuidador/a.

Antes de invitar, administración identifica la ficha y la persona destinataria, comprueba la correspondencia si es el paciente y registra la autorización del paciente o de quien lo representa si es un cuidador. Se conserva quién registró esa comprobación, cuándo y su referencia administrativa. Este registro no es una firma digital ni una verificación automática de representación.

Aceptar la invitación prueba el uso del enlace y, para cuentas existentes, la identidad autenticada correspondiente. No reemplaza la autorización previa. El consentimiento de grabación de `voice.v1` tampoco habilita acceso al círculo.

Revocar retira un vínculo, no borra la cuenta, el paciente ni la historia de acciones. Una cuenta puede conservar otros vínculos. Ninguna invitación ya consumida puede reactivar un acceso revocado. Para volver a habilitarlo, administración debe iniciar una nueva invitación y conservar el antecedente.

| Información | Regla de producto |
|---|---|
| Identidad mínima de la persona cuidada | Visible a miembros autorizados. CU-01 fija una proyección de lectura acotada. |
| Indicaciones y seguimiento compartido | Acceso por paciente y membresía; autoría y origen visibles. Se incorporan desde CU-02. |
| Documento clínico completo, borradores y audio | Continúan bajo las reglas médicas actuales. La membresía no habilita su lectura directa. |
| Resumen del cuidado para el médico | Información declarada por paciente/cuidadores, identificada como tal. CU-04 define su exposición a médicos autorizados del hospital. |
| Bienestar y notas personales | Pertenecen a la cuenta de su autor, no al círculo; no se incluyen automáticamente en resúmenes ni se abren al personal o integrantes. CU-09 implementa esa separación. |
| Gestión administrativa de accesos | Identidad necesaria, estado y autorización; sin contenido clínico. |

Compartir una base de datos no implica compartir todos los permisos. Los controles deben existir en el servidor y en la base. Se comprobarán también las API directas, sin depender del menú visible.

## Flujo central

### Entrada y selección de persona

Administración vincula una cuenta a una ficha. La persona acepta, inicia sesión y reconoce el paciente y el contexto de cuidado. Si tiene varios vínculos, elige explícitamente cuál utilizar. Un cambio de contexto no puede mantener en pantalla registros de la persona anterior.

### Incorporación de la indicación

Inicialmente la persona transcribe lo recibido. Foto y voz son formas de entrada del mismo proceso, completadas en CU-05. La carga conserva texto original o fuente, fecha conocida, profesional declarado y autor de la carga. Los datos desconocidos permanecen desconocidos.

El usuario revisa lo incorporado antes de utilizarlo para organizar el cuidado. Esa revisión confirma la fidelidad de su carga; no se etiqueta como confirmación médica. Si falta una parte de la pauta, puede conservarse la indicación, pero no se inventan horarios, cantidades o duración para programarla.

CU-07 agrega una segunda procedencia: contenido publicado desde una consulta confirmada, con paciente, profesional, consulta y revisión verificables. Publicar y generar acciones de seguimiento no debe convertir opciones farmacológicas sugeridas en prescripciones.

### Organización cotidiana

La pauta expresa qué hacer, cuándo, con qué frecuencia, durante cuánto tiempo y bajo qué condiciones. Cada ocasión prevista se registra por separado. Una instrucción de mañana y noche produce dos ocasiones, no una sola marca diaria.

Se distinguen tareas puntuales, pautas repetidas, recomendaciones sostenidas y acciones condicionales. Una instrucción como observar y consultar si ocurre algo no se convierte automáticamente en una tarea incumplida cada día. Las reglas exactas de recurrencia y zona horaria pertenecen a CU-03; CU-02 debe conservar suficiente información sin suponerlas.

### Registro y novedades

La persona registra que una acción se realizó o informa que no se realizó, con fecha y autor. Una ocasión sin respuesta se mantiene como sin registro. Las correcciones conservan procedencia; no deben modificar silenciosamente el pasado al cambiar una pauta.

El diario reúne síntomas declarados, cambios, dificultades, acontecimientos positivos y preguntas. Su vínculo con el paciente es obligatorio y estable. Anotar una novedad no supone notificación o lectura por un médico.

### Próxima consulta

El resumen abarca fechas explícitas y reúne las indicaciones vigentes durante ese período, registros de cumplimiento, omisiones informadas, datos faltantes, novedades y preguntas. Debe permitir reconstruir de dónde viene cada dato.

El médico lo consulta como información aportada entre encuentros. No se incorpora automáticamente a una consulta confirmada ni se transforma en examen físico, diagnóstico o hallazgo profesional. La primera versión del resumen se construye sin depender de generación con IA.

### Colaboración y bienestar

CU-08 agrega responsables y relevos sobre el mismo registro compartido de cuidado. Dos personas no deben producir dos cumplimientos de la misma ocasión porque ambas tocaron un botón. Ser responsable y ser autor de una marca son conceptos distintos.

CU-09 incorpora el check-in de quien cuida y sus notas privadas. Se distingue siempre de un check-in del cuidado del paciente. El producto no promete asistencia humana ni detección clínica automática a partir de estos datos.

## Conceptos que deben conservarse separados

| Concepto | Qué representa | Qué no demuestra |
|---|---|---|
| Indicación | Instrucción atribuida a una fuente, con procedencia. | Que un nombre de médico escrito por la familia sea autoría verificada. |
| Pauta | Condiciones concretas de aplicación de una indicación. | Que la aplicación pueda completar detalles médicos faltantes. |
| Ocasión | Una instancia prevista según la pauta. | Un recordatorio enviado o una acción realizada. |
| Registro de cumplimiento | Declaración de una persona sobre esa ocasión. | Comprobación clínica o física del cumplimiento. |
| Recordatorio | Aviso para acompañar una ocasión. | Entrega si el canal no la acredita. |
| Novedad | Observación o relato con fecha y autor. | Hallazgo médico confirmado. |
| Resumen | Selección fiel de información de un paciente y período. | Documento clínico confirmado. |
| Asignación | Persona responsable de una acción. | Que ya aceptó o realizó la tarea. CU-08 fijará esa interacción. |

Los porcentajes de seguimiento deben explicar período, denominador y ausencia de datos. No se copiarán los cálculos de rachas y adherencia del HTML como si fueran reglas clínicas.

## Fidelidad de UI/UX al prototipo

La experiencia de paciente y cuidador debe reproducir la UI/UX del HTML de la CEO dentro de cada segmento: jerarquía visual, colores, tipografía, espaciado, tarjetas, formularios, modales, navegación, selección de persona y comportamiento adaptable. La implementación utiliza los componentes y servicios del proyecto, preservando la experiencia visible del prototipo. La interfaz médica existente no sustituye al HTML como referencia visual del portal de cuidado.

Antes de implementar una pantalla, identificar su equivalente en el HTML, revisar CSS y JavaScript relevantes —incluidos contenido dinámico y funciones redefinidas— y recorrerla en un navegador aislado cuando esté disponible. Usar datos ficticios, bloquear o simular llamadas externas y conservar capturas de referencia en móvil y escritorio. Comparar la implementación a los mismos tamaños y con estados equivalentes; registrar diferencias por dependencias que no pudieron cargarse o comportamientos que no pudieron verificarse.

Los permisos, los datos disponibles y el alcance acordado de cada etapa determinan las adaptaciones necesarias. En CU-01, por ejemplo, la invitación administrativa a una ficha existente sustituye los mecanismos de acceso del prototipo que no coinciden con esa decisión. Las pantallas sin equivalente deben seguir sus patrones visuales en el portal; la gestión administrativa conserva los patrones del área administrativa actual. Documentar estas correspondencias y adaptaciones, sin iniciar un rediseño general.

La navegación y el contenido se incorporan por segmentos. Una pantalla de acceso no exige implementar todo el Inicio, y los controles de módulos futuros se incorporan cuando su función esté disponible. Los textos deben reflejar el comportamiento real: no reproducir confirmaciones de envío, guardado o privacidad que la implementación no pueda respaldar.

## Voz, lenguaje y plataforma

Voz incluye entrada y salida: escuchar instrucciones, oír lo interpretado, confirmar o corregir una carga y conocer el resultado de una acción. Dictar para después exigir lectura de varios campos no completa el objetivo de inclusión.

Desde CU-01 las pantallas usan lenguaje simple, controles identificables, teclado y diseño adaptable. CU-05 verificará el recorrido hablado y la compatibilidad real de navegadores y dispositivos. El fragmento «ios.» del contexto no se toma como aprobación de una aplicación nativa; el punto de partida es la aplicación web actual, también utilizable desde móvil.

El lenguaje base de la primera entrega sigue el español de Argentina del producto existente. CU-05 incorpora la adaptación por país y sus pruebas. El idioma o país no altera una indicación ni habilita servicios, normativas o coberturas supuestas.

## Relación con el producto médico actual

| Capacidad vigente | Reutilización prevista | Límite |
|---|---|---|
| Supabase Auth y sesión web | Identidad y acceso de nuevas cuentas. | No agregar pacientes/cuidadores a `staff_profiles`. |
| Fichas y hospitales | Selección administrativa de paciente por ID. | Sin duplicación, fusión automática ni nuevas fichas desde el portal. |
| Invitaciones de personal | Reutilizar utilidades de token y patrones de gestión. | El flujo actual crea cuentas nuevas de personal; no se reutiliza sin adaptar propósito y cuentas existentes. |
| `voice_revisions` | Fuente de la publicación profesional de CU-07. | Sin dar acceso directo a revisiones, borradores, audio o PDF por pertenecer al círculo. |
| Tratamiento y opciones farmacológicas separados | Preservar su significado al publicar información. | Una opción sugerida no se activa como pauta. |
| Agenda y coordinación con secretaría | Se conservan. | Pendiente de cuidado no significa reserva institucional. |
| Auditoría | Registrar accesos administrativos y autoría del cuidado. | Sin tokens, contraseñas ni relatos clínicos en logs técnicos. |

La persistencia compartida estará en el Supabase actual. `localStorage` no será la fuente de verdad de datos clínicos o membresías. Cualquier funcionamiento sin conexión se especificará antes de prometerlo; CU-01 no guarda datos del paciente para uso offline.

## Límites por etapa y cierre de CU-00

Los defectos del HTML que afectan al núcleo son casos de aceptación a evitar: mezcla de familiares, registros que desaparecen al recargar, resúmenes con período incorrecto, indicaciones y hábitos desincronizados, confirmaciones falsas de envío o guardado y notas privadas sin aislamiento comprobado.

CU-00 termina con las decisiones anteriores y el [plan de CU-01](CU-01_ACCESO.md). No requiere activar un backend, alterar contratos clínicos, contactar a la CEO ni validar servicios del prototipo.

Quedan deliberadamente para sus planes: representación detallada de pautas y adjuntos (CU-02), recurrencias y correcciones de cumplimiento (CU-03), selección de datos para el médico (CU-04), proveedores y soporte de voz/foto (CU-05), canal de notificaciones (CU-06), publicación y actualización de versiones médicas (CU-07), reparto y permisos de colaboración más finos (CU-08), y datos e indicadores privados de bienestar (CU-09). Estas decisiones no bloquean CU-01 porque allí no se implementan esas capacidades.
