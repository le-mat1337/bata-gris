# Especificación UX/UI de BataGris

> Actualización 2026-09-23: consultar la [matriz de continuidad clínica](CONTINUIDAD_CLINICA.md) para el alcance nuevo y su verificación. La recuperación UX-04B fue activada en producción según evidencia del 21/09; las notas anteriores sobre ausencia de recuperación son históricas. Cada entorno y las escrituras v2 requieren comprobación propia.

Fecha: 2026-09-16. Base auditada: `934a1335bc32c673b55927fb3e134dc1af6de6c4`.
Estado: dirección propuesta para implementación incremental; sin validación de usabilidad todavía.

## 1. Objetivo y usuario

El médico debe iniciar, registrar, revisar, validar y recuperar una consulta sin tutorial.
En cada pantalla debe reconocer: paciente actual, etapa, siguiente acción, información guardada
 y trabajo pendiente. Diseñar para consultorio y uso completo desde computadora o celular.
La UI debe reducir búsqueda, desplazamiento y repetición, conservando las decisiones médicas.

Criterio de éxito: tareas completas sin ayuda, sin confusión de paciente, sin pérdida silenciosa
de trabajo persistible y sin presentar una propuesta IA como conclusión médica validada.
El tiempo de revisión clínica no se optimiza eliminando decisiones profesionales.

## 2. Límites del producto

- Mantener `draft → summarized → ai_generated → validated`; `transcribed` es legacy.
- Las cuatro etapas visuales no sustituyen los estados de negocio.
- Cada generación IA y transición clínica requiere acción explícita; no encadenar IA automáticamente.
- Mantener las nueve secciones obligatorias definidas por `REQUIRED_SECTION_KEYS`. No aceptar todas,
  ocultar decisiones requeridas ni quitar motivos de rechazo para reducir clics.
- `ai_output` inmutable; originales reconstruidos en servidor. Separar la salida IA de la validada.
- No persistir audio ni transcripción literal; tampoco en localStorage, sessionStorage, IndexedDB,
  caché de service worker, telemetría o borradores. No recuperar columnas transcript legacy.
- Persistir el resumen confirmado según contrato vigente. Un borrador nuevo de revisión requiere
  esquema separado, RLS y reglas explícitas; no reutilizar el campo de resultado validado.
- Identidad del médico de la sesión; autorización en servidor y RLS. Sin service role clínico.
- La ficha administrativa no se añade a prompts ni al análisis; no PHI/PII en logs/analytics.
- Conservar CIE-10 a verificar, probabilidad cualitativa y distinción informado/negado/no informado.
- El score orientativo actual es 1–4. No importar Manchester, cinco niveles, tiempos de espera,
  prescripción, predicción de enfermedades ni CIE-11 desde las referencias.
- Mantener restricción a casos ficticios y avisos del prototipo mientras siga vigente ese alcance.
- No cambiar prompts, modelos, políticas clínicas o permisos como efecto lateral de un rediseño.
- Conservar invitaciones cerradas, login, perfil, administración y compatibilidad de registros legacy.

## 3. Referencias y dirección visual

`references/index-2.html` es la referencia principal: fondo claro, superficies blancas,
acciones con etiquetas, foco en paciente y consulta. Del primer HTML tomar agrupación y contexto;
del tercero, visibilidad de estados. No copiar su funcionalidad ni su integración técnica.

Dirección: fondo gris cálido muy claro, superficies blancas, texto oscuro, un acento teal/verde
petróleo, bordes discretos, sombras mínimas y radios consistentes. Usar tokens semánticos y
componentes shadcn/ui existentes. Mantener Next/React/Tailwind actuales; no añadir una biblioteca
visual ni actualizar dependencias sin necesidad concreta. Nombre visible: `BataGris`, vía `lib/brand.ts`.

Texto clínico: base 16 px, interlineado cómodo y ancho de lectura contenido (aprox. 65–80 caracteres).
Texto secundario legible, no reducir datos esenciales a 9–11 px. Una familia sans serif;
monoespaciada solo cuando ayude, por ejemplo el temporizador. Lucide y etiquetas explícitas.
Color acompañado por texto/icono; rojo reservado para grabación, alertas o acciones destructivas
según contexto. Evitar que todos los paneles parezcan advertencias. Modo oscuro fuera de la primera entrega.

## 4. Arquitectura de información

Objetivo final: Inicio, Pacientes, Consultas y Métricas. Perfil y Salir en menú de cuenta;
Administración separada según permisos. Nueva consulta es una acción destacada, no otra sección vacía.

Rutas propuestas (adaptar a convenciones vigentes): `/`, `/patients`, `/patients/[id]`,
`/consultations`, `/consultations/new`, `/consultations/[id]`, `/metrics`.
Pacientes todavía requiere implementación: no publicar enlaces rotos ni pantallas simuladas
como capacidades disponibles durante etapas intermedias. No cambiar URLs existentes innecesariamente.

Desktop: navegación superior compacta con marca, etiquetas y cuenta (dirección de producto aprobada el 2026-09-24; sustituye la navegación lateral). Mobile: navegación inferior fuera de la
consulta y cabecera compacta. Durante la consulta, priorizar una barra de acción contextual;
evitar dos barras inferiores que compitan. Salida explícita con protección si hay cambios.

## 5. Inicio operativo — UX-HOME

Dirección aprobada e implementada el 2026-09-24: cabecera “Tu día”, fecha argentina y Nueva
consulta; búsqueda de pacientes; columnas Por terminar (60%) y Seguimientos previstos (40%);
consultas validadas recientes debajo. Sin gráficos ni métricas grandes. Apilado en tablet/móvil.

- Por terminar: hasta cinco consultas, total exacto del médico, estados draft/summarized/
  ai_generated/transcribed, orden created_at descendente con desempate por ID. Fecha visible
  de creación, nunca presentada como última actividad. Acceso a todas vía filtro real pending.
- Acciones por ID: Continuar consulta, Generar análisis, Revisar análisis y detalle legacy.
  Los enlaces de análisis/revisión/informe apuntan al resultado existente; navegar no genera IA.
- Seguimientos: follow_up_required=true y fecha hoy/futura, sin filtrar por validación. Dos
  por grupo, paginación por fecha/ID, panel de lectura con nota e identidad y consulta de origen.
  No se fusionan registros ni se infieren reemplazos, incumplimientos o estados de realización.
  Pie: “Estas fechas no son turnos confirmados.” Edición en el flujo existente.
- Recientes: hasta tres validated, orden validated_at descendente (nulos al final), desempate
  por ID. Ver informe abre el resultado; la descarga sigue en el detalle.
- Fecha de Inicio: reloj y zona horaria del dispositivo (decisión de producto actualizada).
  El navegador obtiene la zona mediante Intl, sin geolocalización. Envía día/zona como filtros
  de lectura validados al servidor, manteniendo sesión y RLS. Cabecera, hoy/ayer y grupos
  comparten ese día. DATE se conserva como día calendario, sin conversión de zona.
  Se detectan cambios de día/zona cada 15 segundos y al volver a la pestaña; sin recargar
  bloques si el día y la zona no cambiaron. El servidor muestra carga hasta conocer el
  calendario del dispositivo, evitando una fecha inicial argentina o UTC incorrecta.
  La validación UTC del editor de seguimiento sigue siendo un contrato separado.
- Búsqueda paginada POST autorizada, sin texto identificatorio en URL/storage. Selección por ID
  mediante acción Iniciar consulta reutiliza el alta existente; escribir/abrir ficha no crea nada.
- Carga, vacío, error y reintento independientes por bloque. Sin datos ficticios de fallback.
  Posición, foco y páginas de seguimiento se conservan en memoria del layout, sin datos clínicos
  persistidos en el navegador. Recargar descarta esa memoria.

Mantiene sesión/RLS y avisos del prototipo. Sin migraciones, agenda, mensajería, nuevos estados,
autosave ni activación de capacidades diferidas. Evidencia y límites: [Inicio](evidence/inicio/README.md).

## 6. Pacientes e identificación — UX-PAT

Búsqueda por nombre, apellido o documento con resultados paginados y alcance del médico.
Mostrar identificadores suficientes para homónimos, sin información administrativa innecesaria.
Selección explícita; no seleccionar automáticamente por nombre ni fusionar pacientes por similitud.

Alta rápida: nombre, apellido, documento y fecha de nacimiento como identificación inicial,
con opcionalidad coherente con contratos existentes. Género, cobertura, contacto, domicilio y
estudios en grupos ampliables. Edad derivada y fecha inválida con mensaje asociado al campo.
Mantener la opción explícita Continuar sin identificar; no inventar requisitos obligatorios.

Separar seleccionar paciente, crear paciente y editar ficha. El POST actual reutiliza por DNI
y puede actualizar campos: sustituir esa sorpresa por confirmación/edición explícita.
La selección mediante `patientId` exige validación server-side y RLS; referencias ajenas no revelan existencia.
Definir manejo de duplicados existentes y creación concurrente antes de añadir unicidad en SQL.
No sobrescribir ni borrar silenciosamente datos al iniciar otra consulta.

Ficha: identidad, datos administrativos ampliables e historial paginado del paciente. No inferir
antecedentes longitudinales ni alergias persistentes desde análisis no validado. La consulta mantiene
su paciente asociado: cambiarlo después de capturar contenido queda fuera de este alcance.

## 7. Recorrido de consulta — UX-FLOW

Etapas visuales: Paciente → Registrar consulta → Revisar → Finalizar.
Mostrar progreso textual y contexto del paciente. Permitir volver donde el estado lo admita sin
recrear la consulta ni deshacer transiciones clínicas. No prometer edición de estados inmutables.

### Registro

Grabar consulta y Escribir consulta son opciones visibles. Escribir no es una herramienta de
configuración. Mantener los guards vigentes de consentimiento; revisar por separado si debe
aplicarse la misma condición a escritura, sin modificarla silenciosamente por UX.

Grabación: listo, solicitando permiso, grabando, pausado, audio listo, transcribiendo y error.
Botón de micrófono con etiqueta; el logo no graba. Temporizador legible, controles Pausar/Reanudar/
Detener. Confirmar antes de descartar audio al iniciar otra grabación. No porcentaje ficticio.

Detectar MIME compatible; preservar formato/extensión reales en componente, cliente y endpoint.
Validar tipos y límites; no basta cambiar MediaRecorder si el servidor vuelve a forzar WebM.
Liberar tracks y timers al salir o fallar, manejar interrupciones y prevenir acciones duplicadas.
No prometer grabación en segundo plano. Error de permisos debe distinguirse de formato no soportado,
dispositivo ausente o servicio no disponible. Probar navegador real en iOS y Android cuando sea posible.

### Resumen

Transcripción temporal secundaria y ampliable. Resumen como editor principal, con generación
asistida explícita. Desktop: comparación lateral opcional; mobile: contenido secuencial.
Diferenciar Resumen confirmado por el médico de Síntesis propuesta por IA en el análisis posterior.

Proteger texto editado: confirmar reemplazo al regenerar; una respuesta tardía no pisa cambios
hechos después de iniciada la solicitud. Considerar versión local o respuesta candidata con elección
explícita. Cancelar/regresar no borra cambios sin advertencia. Confirmar resumen solo después de
validación y respuesta exitosa; mostrar error junto al editor manteniendo el contenido.

Después de guardar: Resumen guardado. Ya podés generar el análisis. La acción principal es
Generar análisis orientativo; no dispararlo por navegación, render o finalización del guardado.

### Análisis y revisión

El original es orientativo y conserva fundamento, evidencia, incertidumbre, CIE-10 a verificar,
preguntas faltantes y limitaciones. No crear indicadores de precisión no medidos.

Índice de nueve secciones en desktop; acceso Siguiente pendiente en mobile. Progreso X/9 visible.
Secciones resueltas contraíbles y reabribles; no ocultar alertas relevantes por defecto ni permitir
aceptar una sección sin contenido accesible. Toda decisión sigue siendo explícita.

Estados locales: Pendiente, Editando, Falta motivo, Revisada. Editar con texto vacío y Rechazar sin
motivo no cuentan como resueltos. Cambiar una decisión debe conservar ediciones mientras no se
confirme descarte. Vista previa de la versión final antes de confirmación; no marcar validada antes
del éxito del servidor. Sin Aceptar todo. Atajos opcionales nunca sustituyen controles visibles.

### Resultado y seguimiento

Mostrar versión validada, fecha y profesional; descargar PDF generado desde datos autorizados en
servidor. Carga/error de descarga accionables; no reemplazar por HTML de error descargado como PDF.
Secciones rechazadas mantienen motivo y no muestran propuesta IA como contenido final.

Seguimiento: fecha/nota y decisión de interconsulta según contrato actual. No llamar a guardar fecha
Turno agendado ni decir Recordatorio enviado: no hay agenda ni mensajería en este alcance.
La sugerencia basada en score IA debe identificarse como propuesta original, especialmente si el
médico modificó/rechazó triage. No recalcular una decisión clínica a partir de texto libre editado.
Feedback IA opcional al final; no afirmar que entrena el modelo automáticamente.

## 8. Continuidad y persistencia — UX-SAVE

| Dato | Persistencia/recuperación |
|---|---|
| Consulta draft y paciente | Recuperar por mismo ID, sin POST duplicado |
| Audio/transcripción temporal | Solo memoria; explicar pérdida al cerrar; nunca almacenamiento persistente |
| Resumen confirmado | Servidor, según contrato actual |
| Resumen en edición sin confirmar | Memoria en alcance inicial; proteger salida, no prometer recuperación |
| Revisión parcial de nueve secciones | UX-04B verificada y habilitada en local; retención B y limpieza automática comprobadas; despliegue pendiente |
| Resultado validado | Contrato vigente; original IA inmutable |

Reabrir draft ofrece continuar captura o escritura sobre la consulta existente. Si se perdió
material temporal, explicarlo y permitir reingreso; no afirmar que fue recuperado.

Guardas al navegar y aviso de cierre cuando el navegador lo permita. No depender exclusivamente
de beforeunload en mobile. Reintentos de operaciones persistentes deben verificar estado real para
no duplicar consultas/generaciones después de timeout. Al recibir 401 pedir reingreso sin exponer
datos; no prometer conservar memoria después de un cierre. 409 requiere reconciliar estado, no pisarlo.

Estados de guardado exactos: Cambios sin guardar, Guardando, Guardado y No se pudo guardar.
Solo anunciar Guardado tras confirmación. La validación parcial no es validación final.

ADR-022 aprueba retención B y borrado; D22-04 se verifica por entorno antes de activar.
En local está comprobada desde el 2026-09-21. Exige schema separado, RLS por médico,
versionado del borrador y vínculo verificable al análisis. Control optimista de concurrencia:
si otra pestaña cambió la versión, mostrar conflicto; nunca último escritor gana silenciosamente.
No guardar transcripciones ni audio bajo nombres nuevos; no introducir autosave de texto literal.

## 9. Listas y métricas — UX-LIST

Historial con búsqueda, filtros fecha/estado, orden estable y paginación server-side. Conservar
filtros y posición al regresar. No enviar todos los pacientes/consultas al navegador para filtrar.
Minimizar select/payload. Búsquedas de nombre/documento no deben terminar en logs o analytics;
evitar datos identificatorios en URLs persistidas en historiales sin evaluar ese riesgo.
Resultados: identidad, fecha, estado y acción; motivo solo si existe y con procedencia coherente.

Métricas en destino propio, manteniendo preferencias. Explicar período, denominador y si cuenta
pacientes únicos o consultas. Separar error de carga de cero/sin actividad. Datos también legibles
sin hover, no únicamente mediante color. No introducir gráficos clínicos derivados de texto IA,
precisión, adherencia, ahorro de tiempo, etnia o patología sin alcance y datos aprobados.

## 10. Responsive y accesibilidad — UX-A11Y

| Área | Desktop | Mobile |
|---|---|---|
| Identidad | Cabecera compacta ampliable | Nombre/identificador breve ampliable |
| Formulario | Dos columnas donde ayude | Una columna |
| Revisión | Índice y contenido | Sección expandida y siguiente pendiente |
| Listados | Filas legibles | Tarjetas compactas |
| Filtros | Barra | Panel con filtros activos visibles |
| Formularios largos | Página/panel amplio | Pantalla completa |

Objetivos: controles principales 44–48 px, inputs 16 px, zoom habilitado, flujo a 320 CSS px,
contraste WCAG AA (texto normal 4.5:1; texto grande 3:1; controles relevantes 3:1), foco visible,
orden lógico y etiquetas programáticas. Color no es el único indicador. Errores asociados al campo,
foco al primer error y anuncios aria-live moderados. Respeto por reduced-motion. Diálogos con foco
contenido y restaurado al cerrar. Sin dependencia de hover, gestos ocultos ni iconos sin nombre.

Barras fijas reservan espacio, respetan safe areas y no tapan foco/teclado. Evitar múltiples scrolls
anidados y scroll horizontal global. Probar 360/390, 768 y 1280/1440 px, además de reflow a 320 y zoom.
No declarar compatibilidad Safari/Android únicamente por emulación de ancho.

## 11. Lenguaje y estados comunes — UX-COPY

Voseo profesional consistente: Revisá, Confirmá, Guardá. Acciones con verbo y objeto.
No mostrar variables de entorno, proveedor de DB, nombres de columnas o stack traces al médico.
Metadatos de trazabilidad bajo demanda, sin eliminarlos.

| Situación | Mensaje/acción |
|---|---|
| Servicio sin configurar | La transcripción no está disponible. Reintentar o continuar por escrito. |
| Resumen guardado | Resumen guardado. Generar análisis orientativo. |
| Draft reabierto | Esta consulta está pendiente. Continuar consulta. |
| Validación incompleta | Faltan X secciones. Ir a la siguiente pendiente. |
| Campo inválido | Mensaje específico y asociado al campo; nunca Payload inválido como única ayuda |
| Análisis incompatible | Revisión manual/soporte según capacidad real; no ofrecer regeneración prohibida |
| Resultado vacío | Explicar ausencia y siguiente acción |

No esconder errores en toast efímero como único canal. Mantener entradas ante error recuperable.
Login/invitación/reset/perfil conservan estados y restricciones; no copiar Google login de los HTML.

## 12. Auditoría inicial y trazabilidad

| Hallazgo comprobado en base auditada | Fuente | Requisito |
|---|---|---|
| Métricas preceden consultas | app/(protected)/page.tsx | UX-HOME |
| Ficha extensa de cuatro bloques | components/consultations/patient-basic-form.tsx | UX-PAT |
| Cierre del resumen prioriza inicio | components/consultations/new-consultation-flow.tsx | UX-FLOW |
| Draft sin acción de continuar | app/(protected)/consultations/[id]/page.tsx | UX-SAVE |
| Revisión parcial solo en useState | components/consultations/clinical-validation-panel.tsx | UX-SAVE |
| Estado de tarjeta puede adelantarse a validez | components/consultations/validation-section-card.tsx | UX-FLOW |
| Respuesta IA reemplaza editor | components/consultations/clinical-summary-review.tsx | UX-FLOW |
| MIME WebM fijado en tres capas | components/voice-recorder.tsx; lib/transcription.ts; app/api/transcriptions/route.ts | UX-FLOW |
| Reuso por DNI actualiza ficha; lista sin paginación | app/api/consultations/route.ts | UX-PAT, UX-LIST |
| Errores de agregación devuelven vacíos | lib/dashboard/queries.ts | UX-LIST |
| Detalle administrativo precede contenido | app/(protected)/consultations/[id]/page.tsx | UX-FLOW |

Revalidar contra HEAD antes de implementar; no asumir que la auditoría permanece idéntica.

## 13. Fuera de alcance y decisiones pendientes

Fuera: motor predictivo, Manchester/cola de guardia, mapa corporal, enfermería, mensajería,
CSV masivo, cambios de proveedor, prescripción, CIE-11, entrenamiento automático, modo offline
con datos clínicos y rediseño funcional del admin. Mejoras responsive compartidas no deben romperlo.

Pendientes acotados: operación de limpieza automática D22-04 en remoto (comprobada en local; restauración de borradores aceptada el 2026-09-21); política de consentimiento para escritura;
recuperación de legacy incompatible; reglas de duplicados/documentos en gestión de pacientes.
Las tareas independientes pueden avanzar con contratos actuales. Documentar una propuesta concreta
antes de solicitar una decisión; no expandir el alcance ni eliminar guards para resolver el conflicto.

## 14. Fuentes de accesibilidad y plataforma

- https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- https://www.w3.org/WAI/WCAG22/Understanding/reflow.html
- https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html
- https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static

44–48 px es el objetivo de comodidad de este producto; el mínimo WCAG 2.2 AA para target size
es 24×24 CSS px con excepciones. No confundir estos criterios.

### Directorio y ficha rápida aprobados — 2026-09-24

`/patients`: título con total propio; alta existente; buscador con debounce/Enter y filtros exclusivos
Todos / Con consultas pendientes / Con seguimiento previsto. Orden global Última consulta, Nombre A–Z
o Incorporados recientemente; diez filas por página con cursor y corte temporal. El total filtrado
es independiente del total propio. Última consulta siempre refiere a creación, y su estado es del mismo
registro. Pendientes incluye legacy y excluye validated; el badge cuenta todas las pendientes.

Tabla compacta con identidad, edad actual desde nacimiento (meses/días en menores), cobertura registrada,
última consulta y acciones. Edad legacy explícita; cobertura desconocida no se convierte en Sin cobertura.
Sin selección por defecto; desktop amplio conserva las dos columnas y muestra un placeholder en la ficha.
Abrir/cerrar conserva el ancho de la tabla; en anchos menores la ficha sigue siendo un diálogo accesible.
Datos mínimos bajo demanda, dos consultas y seguimientos requeridos hoy/futuros de ese paciente, expansión
acotada y enlace a origen. Ninguna lectura crea consulta o genera IA. Editar datos e historial completo
navegan al detalle vigente; Nueva consulta usa la creación explícita existente por ID autorizado.

Errores independientes, reintento y descarte de respuestas atrasadas; filtros/cursor/foco/scroll solo en
memoria de navegación. [Evidencia y límites de concurrencia](evidence/patients/README.md).

La ficha lateral y su placeholder se mantienen desde 1024 px. Entre 1024 y 1359 px, el listado
compacta columnas: edad junto a la identidad y cobertura en la ficha rápida; las acciones conservan
su tamaño legible. Desde 1360 px se muestran las cinco columnas. Debajo de 1024 px se mantiene el diálogo.
