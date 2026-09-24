# Estado de implementación UX

> Actualización 2026-09-23: consultar la [matriz de continuidad clínica](CONTINUIDAD_CLINICA.md) para el alcance nuevo y su verificación. La recuperación UX-04B fue activada en producción según evidencia del 21/09; las notas anteriores sobre ausencia de recuperación son históricas. Cada entorno y las escrituras v2 requieren comprobación propia.

Actualizado: 2026-09-18. Base de auditoría: `934a1335bc32c673b55927fb3e134dc1af6de6c4`.
Rama de especificación: `docs/ux-redesign-spec`.

## Situación actual

**UX-01 implementada y verificada en entorno local**, con alcance y límites detallados en
[evidencia UX-01](evidence/ux-01/README.md). No equivale a validación con médicos ni en dispositivos físicos.
Rama de implementación: `feat/ux-01-base-navegacion`, basada en `b09f81a` (árbol inicial limpio).

**UX-02 implementada**, con verificación local detallada en [evidencia UX-02](evidence/ux-02/README.md).
Rama `feat/ux-02-continuidad-borradores`, basada en UX-01 `9ef8222` (árbol inicial limpio).

**UX-03 implementada y verificada localmente**, con [evidencia y límites](evidence/ux-03/README.md).
Rama `feat/ux-03-registro-audio-resumen`, basada en UX-02 `0240c3f` (árbol inicial limpio).

**UX-04A implementada y verificada localmente**, con [evidencia y límites](evidence/ux-04a/README.md).
Rama `feat/ux-04a-revision-finalizacion`, basada en UX-03 `68fbd74` (árbol inicial limpio).
**UX-05 implementada y verificada localmente**, con [evidencia y límites](evidence/ux-05/README.md).
Rama `feat/ux-05-pacientes-historial-metricas`, basada en UX-04A `76372ed` (árbol inicial limpio).
**UX-06 verificada en el alcance local disponible**, con correcciones de editor y mensajes 503,
[matriz de aceptación y pendientes explícitos](evidence/ux-06/README.md).
Rama `feat/ux-06-verificacion-integral`, basada en UX-05 `a0bb644` (árbol inicial limpio).
**UX-04B habilitada y probada con persistencia real en local (2026-09-21).**
Playwright MCP contra la app y PostgreSQL: recuperación, conflictos, respuestas perdidas,
descarte, guardado antes de previa y cierre transaccional. pg_cron elimina vencidos cada
cinco minutos; se comprobó una purga sin visitas. /admin muestra el estado operativo.
La decisión de producto acepta reaparición de parciales tras restaurar un backup, sin
purga especial ni reconciliación externa. Audio/transcripción continúan solo en memoria.
Ver [resultados y límites](evidence/2026-09-21-prueba-local/README.md) y
[preparación del despliegue](evidence/2026-09-21-prueba-local/preparacion-deploy.md).
Las cuatro migraciones remotas se aplicaron y la limpieza se comprobó el 2026-09-21;
la recuperación remota se activó después de publicar y comprobar la app compatible.
[Migraciones](evidence/2026-09-21-migraciones-remotas/README.md) y
[publicación comprobada](evidence/2026-09-21-despliegue/README.md). Main publicado en Vercel.

| Etapa | Estado | Evidencia / commit de implementación |
|---|---|---|
| UX-01 | Verificada | Alcance local: [capturas, comandos y límites](evidence/ux-01/README.md); commit de esta entrega en la rama de implementación |
| UX-02 | Verificada | Alcance local: [27 comprobaciones, capturas y límites](evidence/ux-02/README.md); commit de esta entrega en la rama de implementación |
| UX-03 | Verificada | [Audio, contratos, capturas y regresión UX-02](evidence/ux-03/README.md) |
| UX-04A | Verificada | [Revisión, previa, cierre/PDF y regresiones](evidence/ux-04a/README.md) |
| UX-04B | Verificada localmente; despliegue pendiente | [Prueba integrada](evidence/2026-09-21-prueba-local/README.md); limpieza y recuperación activas solo en local |
| UX-05 | Verificada localmente | [Pacientes, historial, concurrencia, RLS y regresiones](evidence/ux-05/README.md) |
| UX-06 | Verificada (alcance local) | [Regresiones, correcciones, matriz y pendientes](evidence/ux-06/README.md); sin certificación multiplataforma/clínica |

Estados permitidos: Pendiente, En curso, Bloqueada, Implementada pendiente de verificación,
Verificada, Diferida. Verificada requiere evidencia de los criterios de aceptación aplicables.

## Decisiones registradas

| ID | Decisión | Estado |
|---|---|---|
| D-01 | Especificación versionada, ejecución por etapas, primer alcance UX-01 | Acordada en conversación |
| D-02 | index-2 como dirección visual principal, sin copiar sus contratos | Propuesta de diseño para primer incremento |
| D-03 | Contratos clínicos actuales, audio/transcripción efímeros y original IA inmutable | Restricción vigente del repo |
| D-04 | Pacientes como funcionalidad nueva; no simular que ya existe | Alcance del plan |
| D-05 | Revisión parcial persistida separada del resultado validado | [ADR-022](../DECISIONS.md#adr-022-revisión-parcial-recuperable-y-retención-acotada--ux-04b), aceptada el 2026-09-18 y simplificada el 2026-09-21; D22-04 comprobada solo en local |

## Decisiones pendientes acotadas

| Tema | Etapa afectada | Conducta mientras se resuelve |
|---|---|---|
| Limpieza automática y excepción de restauración | UX-04B | D22-02/03 aceptadas; repetir comprobación D22-04 en destino remoto en [ADR-022](../DECISIONS.md#adr-022-revisión-parcial-recuperable-y-retención-acotada--ux-04b) antes de activar persistencia |
| Consentimiento en modalidad escrita | UX-03 | Conservar guards existentes; proponer separación sin bypass |
| Regla universal de identidad / normalización / fusión | Fuera de UX-05 | ADR-021: coincidencia exacta visible, selección por ID o ficha separada explícita; sin unicidad ni fusión |
| Recuperación de legacy incompatible | UX-02/04A | Mensaje fiel a capacidad real; no regenerar original inmutable |

## Observaciones del paquete de referencias

Se detectaron valores de credenciales incrustados en `index-2.html`; se reemplazaron antes
de versionar. Se agregó CSP restrictiva a los tres archivos para bloquear scripts/conexiones.
No se ejecutaron ni se probaron credenciales. Si estaban activas, corresponde revocarlas/rotarlas
fuera de este cambio; sanear una copia no invalida los valores originales.

## Registro por sesión

Los registros siguientes describen cada cierre histórico. Las menciones de UX-04B diferida/no
autorizada corresponden a esas entregas; la aprobación del 2026-09-18 consta en Situación actual.

### 2026-09-16 — UX-01

- Base real `b09f81a4e33774bf026b360026829d9c359fa9d6`; diferencia con `934a133` solo documental.
  No AGENTS.md aplicable. CLAUDE.md contrastado con ADRs posteriores y endpoints actuales.
- Tokens, controles de 44–48 px, navegación lateral/móvil, menú de cuenta con perfil/logout y
  Administración según permiso. Sin destino Pacientes ni opciones de métricas pendientes.
- Inicio prioriza Nueva consulta, hasta 3 pendientes y 5 recientes; actividad breve con conteos
  exactos propios. `/consultations` reutiliza el GET vigente, sin nueva búsqueda/paginación.
- `/metrics` conserva agregados y preferencias; los errores de carga no se convierten en cero.
  Las funciones de métricas usadas por endpoints conservan su comportamiento anterior por defecto.
- Ficha progresiva sin quitar campos ni alterar opcionalidad; progreso visual y paciente asociado
  consultado desde el servidor; detalle administrativo ampliable. Se aclara memoria local y guardado.
- Lint exitoso (10 warnings preexistentes); build exitoso con TypeScript. `git diff --check` limpio.
- Recorrido en Chromium headless/Playwright contra Supabase local: login, vacío, errores 503
  controlados y reintentos, valores al contraer, consentimiento, consulta escrita y resumen guardado,
  detalle, historial, preferencias persistidas, teclado, perfil, admin por rol, logout y enlaces
  inválidos de invitación/reset. Ver registro completo en [resultados.json](evidence/ux-01/resultados.json).
- Inicio/Nueva consulta capturados a 390 y 1440; reflow a 320/390/768/1440 sin overflow global.
  Ficha expandida a 320 y controles dentro del viewport. Contraste de tokens medido y foco visible.
  Zoom CSS 200% comprobado; **no** zoom nativo, dispositivos físicos, teclado virtual ni safe areas físicas.
- Sin prueba de audio/IA/PDF/validación completa ni usuarios médicos; no se afirma haberlas ejecutado.
  Fallos server-side de métricas/contexto revisados en código, no inyectados en el navegador.
- Sin nuevo schema, ADR, retención, storage de transcripción/audio, cambios de prompts/modelos,
  endpoints clínicos o permisos. Referencias y CSP intactas. Sin infraestructura/merge/despliegue.
- Históricos corregidos en CLINICAL_SAFETY.md según ADR-017. Sin nueva contradicción clínica bloqueante.
- Próxima acción: UX-02, reabrir draft conservando ID y proteger trabajo temporal al navegar.
  No usar “Ver borrador” actual como evidencia de recuperación. UX-04B sigue sin política de retención aprobada.

### 2026-09-16 — UX-02

- Base comprobada: rama UX-01 en `9ef8222`, sin cambios ajenos. Sin AGENTS.md aplicable;
  CLAUDE.md contrastado con ADR-017 y ADRs posteriores. Rama nueva basada en esa base, sin main.
- El detalle `draft` reutiliza captura/escritura con ID existente y paciente del servidor.
  Crear consulta navega al ID confirmado; recargar permite reingresar material temporal, no recuperarlo.
- Resumen asistido como propuesta aparte; reemplazo confirmado y editor conservado ante respuesta tardía.
  Guardado confirmado refresca el detalle y ofrece análisis manual; nunca lo genera al navegar.
- Guardas de enlaces, historial, logout y beforeunload para ficha inicial, captura, resumen y revisión
  parcial; liberación de tracks al confirmar salida/desmontar, incluso permiso de micrófono tardío.
  Aviso explícito de límites móviles y pérdida de memoria al cerrar/recargar.
- GET sin caché antes de enviar y después de respuestas inciertas/409. Bloqueo síncrono de doble envío.
  Análisis incierto permite comprobar sin reenviar. Alta sin ID conocido remite a Consultas para evitar
  duplicados; no adivina identidad ni empareja por nombre. Validación muestra la versión del servidor.
- Confirmación de resumen idempotente si es idéntico. Escrituras condicionales por estado y
  `summary_confirmed_at` existente; timestamp monotónico al confirmar. Análisis comprueba fila
  efectivamente actualizada y versión del resumen antes de auditar; no altera prompts ni schemas.
  El token técnico evita colocar texto clínico en filtros/URLs de PostgREST.
- Sin tablas, migraciones, autosave, políticas nuevas, storage de audio/transcripción, modificaciones
  de endpoints de audio, proveedores ni dependencias. Nueve decisiones/motivos, consentimiento escrito,
  auth/RLS, invitaciones, legacy y original IA inmutable conservados. CSP/referencias intactas.
- Lint sin errores (10 warnings heredados), build/TypeScript exitosos; 27 comprobaciones contra
  Supabase local y Chromium, con micrófono sintético, respuestas perdidas y timeout real de 20 s.
  Capturas a 390/1440 y reflow a 320; sin dispositivos móviles físicos ni IA real.
- Comandos, capturas, escenarios comprobados y límites en [evidencia UX-02](evidence/ux-02/README.md).
  UX-04B sigue pendiente de retención; ninguna recuperación de revisión parcial activada.

### 2026-09-16 — UX-03

- Modalidades claras con descarte confirmado, mismo ID/paciente y consentimiento sin cambios.
- Captura con MIME negociado, tamaño acotado, estados explícitos, limpieza y permisos tardíos.
  Reintento con audio en memoria y bloqueo síncrono de doble envío. Sin retry automático del SDK.
- Editor de resumen principal, transcripción secundaria y propuesta/reconciliación UX-02 intactas.
- Lint/build correctos; contrato con proveedor simulado, Chromium con micrófono sintético,
  regresión completa UX-02. Capturas a 390/1440 y reflow a 320. Ver evidencia para distinción
  entre mocks y capacidades reales; sin dispositivos físicos, IA real ni zoom nativo.
- Sin persistencia nueva, modificaciones de prompts/modelos, tablas, auth/RLS ni políticas clínicas.
  Consentimiento escrito y retención UX-04B pendientes; propuesta acotada en evidencia UX-03.
- Próxima etapa UX-04A. Sin merge, push ni despliegue.

### 2026-09-16 — UX-04A

- Base comprobada `68fbd74`, sin cambios ajenos ni AGENTS.md aplicable; CLAUDE.md, ADR-017,
  contratos y referencias saneadas contrastados antes de editar. Rama nueva desde UX-03.
- Nueve secciones navegables, progreso y pendientes con validez de schemas existentes; tarjetas
  reabribles, foco útil y texto/motivo conservados. Triage, pautas y limitaciones siguen visibles
  al contraer. Cambio de decisión con aviso y cancelación; edición retenida solo en memoria.
- Previa local desde el mismo payload del envío, diferenciando original IA, edición y rechazo.
  No persiste ni firma. Nueve decisiones válidas obligatorias; cierre tras GET reconciliado,
  versión efectivamente guardada (también ante otra pestaña), fecha y profesional.
- Descarga PDF con bloqueo/carga/error y comprobación de tipo/cabecera; endpoint autenticado
  existente. Orden final: informe/PDF, seguimiento y feedback opcional. Sugerencia de interconsulta
  rotulada como original IA; guardar fecha no promete agenda ni mensajes.
- Chromium headless contra Supabase local, IA externa desactivada: errores/timeout real/respuesta
  perdida/409, protección de salida, PDF real y versión final. Capturas 390/1440 y reflow 320.
  Regresiones completas UX-02 (27) y UX-03 (10 + 4 grupos de contrato) en evidencia separada.
- Lint sin errores (10 warnings heredados), build/TypeScript y diff-check correctos. Comandos,
  distinción entre mocks y navegador real, alcance y límites en la evidencia.
- Sin tablas, migraciones, autosave, persistencia parcial/temporal, cambios de prompts/modelos,
  consentimiento, retención, auth/RLS ni contratos clínicos. HTML/CSP intactos.
- UX-04B no autorizada por esta entrega; requiere decisión y ADR. Sin merge, push ni despliegue.

### 2026-09-16 / 2026-09-17 — UX-05

- Rama nueva desde UX-04A `76372ed`; instrucciones y estado real verificados, sin cambios ajenos.
- Pacientes, alta breve, ficha administrativa editable e historial paginado; selección por ID
  autorizado no escribe ficha. Contrato estricto existente/nuevo/anónimo, sin doctorId del cliente.
- DNI coincidente visible, selección o ficha separada con confirmación explícita. Sin unicidad,
  fusión/borrado ni normalización heurística. RPC con sesión/RLS, versión y lock por médico.
- Búsquedas POST hasta la DB, listas mínimas de 20 y cursor fecha/ID; filtros/posición/foco en memoria.
  Estados legacy preservados; sin inferencias clínicas longitudinales.
- Métricas/preferencias conservadas; errores explícitos, lecturas por lotes sin truncado a primera
  página; período/denominador y valores tabulares accesibles sin hover.
- Migración `202609160001` solo local. Detectada deriva local previa `0012/0013`, ausente del repo:
  no se revirtió ni se incluyó. Límites y comandos detallados en evidencia.
- Chromium real, anchos emulados 390/1440 y reflow 320, dos médicos ficticios, concurrencia,
  errores inyectados y regresiones completas UX-02/03/04A. Sin IA externa ni dispositivos físicos.
- UX-04B sigue diferida/no autorizada. UX-06 debe explicitarlo; no recuperación de revisión parcial.

### 2026-09-17 — UX-06

- Base real UX-05 `a0bb644`, árbol limpio, rama propia. Sin AGENTS.md aplicables; CLAUDE.md
  contrastado con ADR-017/021, plan, seguridad y evidencia previa.
- Correcciones reproducidas: lectura de versión en conflicto sin manejo de desconexión;
  alta persistida con JSON truncado sin bloqueo de repetición. El editor conserva cambios,
  exige lectura explícita después de respuesta incierta y controla errores/timeout de recuperación.
- Iniciar consulta desde ficha en edición ya no descarta trabajo: exige guardar/cancelar antes.
  Campo legacy bloqueado durante guardado; alta posterior conserva asociación e identidad.
- Mensajes 503 reales de resumen/análisis orientados al médico, sin instrucciones `.env`.
  Estados, payloads, consentimiento, prompts/modelos y generación manual conservados.
- Scripts UX-05 admiten output separado; se retiró su aplicación automática de migraciones.
  Todas las regresiones pertinentes ejecutadas en UX-06 sin sobrescribir evidencia histórica.
- Chromium real headless, Supabase local e IA externa desactivada. Audio sintético; IA y fallos
  de transporte simulados según cada grupo. PDF real extraído; aislamiento, identidad, revisión,
  reconciliación, pacientes, filtros, métricas y cuentas/roles con evidencia enlazada en la matriz.
- Matriz 320/360/390/768/1280/1440 CSS px, capturas desktop/mobile, teclado y foco en regresiones.
  Sin dispositivos físicos, Safari/Firefox, lector de pantalla, zoom nativo ni médicos. Error de
  agregación solo con DB mock, sin caída real de Supabase ni error SSR de Métricas end-to-end.
- Lint/build correctos, 10 warnings heredados. Funciones locales coincidentes, SECURITY INVOKER/RLS
  comprobados, marcadores ficticios ausentes en las superficies auditadas. Muestreo no equivale a
  auditoría total de observabilidad. Sin cambios de esquema/infraestructura.
- Deriva `0012/0013` documentada, sin utilizar/revertir/incorporar ni resetear. No certifica instalación
  limpia. Límites ADR-021 (alta no atómica y falta de snapshot/idempotencia global) conservados.
- **UX-04B diferida y no autorizada; revisión parcial solo en memoria, sin recuperación tras recarga/cierre.**
  Sin merge, push ni despliegue. Siguiente paso: revisión del diff y verificaciones pendientes con
  las capacidades apropiadas; evidencia local no implica aprobación clínica ni de despliegue.

### 2026-09-18 — UX-04B

- Base `d98ed70` y árbol limpio comprobados. Implementación en rama existente; evidencia inicial intacta.
- Entidad separada, marcador técnico, RLS, médico activo, referencia al original, generación/versión/operación.
- Autosave/guardado manual, recuperación pendiente, conflictos comparables y descarte confirmado; previa
  contra versión guardada y cierre transaccional con eliminación parcial. Contratos clínicos conservados.
- SQL real en transacción revertida, API/DB mock y navegador real con parcial simulado. Regresiones
  UX-02/03/04A y editor/contrato UX-05. Sin declarar recuperación integrada ni SLA de limpieza.
- Migración preparada sin aplicación durable; ningún job instalado. D22-04 no resuelta; no habilitada.
- Sin merge, push, despliegue, upgrades, proveedor de IA ni datos reales.

## Cierre de prueba integrada del 2026-09-21

El estado histórico del 2026-09-18 sin migración/job queda reemplazado, para local, por
la [prueba integrada con MCP](evidence/2026-09-21-prueba-local/README.md). Audio real,
IA real y recuperación real comprobados. Correcciones de reproductor, transporte de IA,
hidratación de métricas y fecha ISO de validación. Limpieza automática cada cinco minutos.
Pendiente únicamente el trabajo de destino y publicación detallado en la preparación de deploy,
con límites de prueba explícitos; no se ejecutó merge, push ni despliegue.

### Integración posterior con main — 2026-09-21

Los nueve conflictos con origin/main 559a60a se resolvieron en la rama UX tras el checkpoint
33d098b. Build, lint, contratos, SQL de main y recorridos MCP aprobados;
[detalle](evidence/2026-09-21-integracion-main/README.md). Main y los entornos remotos no
se modificaron. Las migraciones 0012/0013 ya están versionadas al incorporar main.

## Directorio de pacientes y ficha rápida (2026-09-24)

Continuidad de Inicio en `refactor/new-ui-ux`: `/patients` usa un directorio específico con búsqueda
POST automática, filtros y órdenes globales, conteos reales, tabla compacta y ficha rápida responsive.
Conserva RegistryList compartido, editor versionado, creación explícita y shell. Migración mínima
`202609240001_patient_directory.sql` y ajuste de permisos `202609240002` aplicados en local y cloud. [Decisiones, pruebas, capturas y límites](evidence/patients/README.md).

## Continuidad clínica — 2026-09-23

I1–I5 implementados en la rama `feat/continuidad-clinica`; alcance y evidencia por capacidad en [CONTINUIDAD_CLINICA.md](CONTINUIDAD_CLINICA.md). Contratos v1/v2/v3, PostgreSQL descartable y Chromium con datos ficticios. La instalación y activación en entornos compartidos y los proveedores reales no forman parte de esta entrega.

## Integración de continuidad en refactor — 2026-09-24

Se incorpora `feat/continuidad-clinica` preservando la UI de refactor y las migraciones cloud existentes. [Pruebas, cambios de DB y límites](evidence/integracion-refactor-continuidad/README.md).
