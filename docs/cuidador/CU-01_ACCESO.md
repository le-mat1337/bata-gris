# CU-01 Plan de acceso de pacientes y cuidadores

Estado: implementado y verificado localmente el 14 de octubre de 2026; resultados, instalación y límites en [ESTADO.md](ESTADO.md). Especificación original del 13 de octubre de 2026. Requiere [CU-00](CU-00_PRODUCTO.md). Este plan no autoriza ejecutar CU-02 ni las etapas siguientes.

## Objetivo y alcance

Administración puede invitar a una persona como paciente o cuidadora de una ficha existente, comprobar el estado del vínculo y revocarlo. La persona acepta la invitación con una cuenta nueva o existente y entra a un espacio de cuidado que muestra únicamente sus pacientes autorizados.

El resultado de CU-01 es ese acceso completo, incluida recuperación administrativa de contraseña. No incluye indicaciones, datos clínicos, edición de la ficha, diario, tareas, notificaciones, fotos, IA, voz, invitaciones emitidas por integrantes ni una vista del resto del círculo. No se crean botones que simulen esas funciones.

## Referencia de UI/UX y correspondencia con el HTML

Leer directamente `el HTML de referencia de la CEO` antes de implementar la interfaz. Es la referencia obligatoria de apariencia e interacción del portal de cuidado. El PDF `/home/mat/Work/Bata_Gris_resumen.pdf` aporta contexto; los documentos de CU-00 y CU-01 no reemplazan la inspección de pantallas, CSS y JavaScript del prototipo.

Identificar los equivalentes de acceso, formularios, selección de persona, estructura de navegación y modales aplicables a CU-01. Reproducir su composición, tipografía, colores, espaciado, controles y comportamiento móvil/escritorio en los componentes de la aplicación. Registrar una correspondencia entre pantalla del HTML, ruta implementada y adaptaciones necesarias. Las pantallas nuevas del portal usan esos mismos patrones; `/admin/cuidado` conserva los del área administrativa existente.

Conservar las decisiones de acceso de este plan: invitación administrativa, ficha existente, cuentas nuevas o existentes y proyección mínima. Esas decisiones pueden cambiar pasos o campos respecto del HTML y deben quedar explicadas. No incorporar landing comercial, planes, alta autónoma de pacientes o módulos posteriores para completar visualmente el prototipo.

Recorrer el HTML en un navegador aislado con datos ficticios y llamadas externas bloqueadas o simuladas. Conservar capturas de referencia y compararlas con la implementación en los mismos tamaños. La fidelidad visual y de interacción forma parte de la aceptación de CU-01; si una dependencia impide comprobarla, registrar el límite sin declararla verificada.

## Decisiones y punto de partida

Las decisiones de usuario que gobiernan la entrega son: pacientes y cuidadores con cuenta; invitación a ficha existente; administración como único actor que habilita o revoca; misma aplicación y Supabase actuales.

Las siguientes elecciones técnicas completan el alcance de CU-01:

- Autenticación por correo y contraseña mediante el proveedor ya configurado. Alta pública cerrada; sin Google, SMS, magic links o nuevas dependencias de mensajería en esta entrega. Desde ADR-034 (2/11/2026): mails con Resend, «¿Olvidaste tu contraseña?» por mail e invitación al portal sin ficha, con el mismo enlace `/invite/care/<token>`.
- Invitación de un uso con vigencia fija de 14 días; recuperación de contraseña con vigencia de 3 días, coherentes con los valores actuales.
- Administración copia el enlace y lo entrega por su canal habitual. La aplicación dice «Enlace creado» o «Copiar enlace», nunca «Invitación enviada».
- Identidad de cuidado separada de `staff_profiles`. No ampliar el enum de personal ni convertir a un cuidador en secretario para permitirle entrar.
- Un círculo por `patients.id`, conservando `hospital_id`; ninguna coincidencia de documento, nombre, teléfono o correo fusiona fichas.
- Un vínculo activo por cuenta y círculo; un titular paciente activo por círculo; varios cuidadores. Para cambiar el tipo de vínculo se revoca y se invita nuevamente.
- Las cuentas pueden tener distintos vínculos y combinar acceso de cuidado con un rol de personal o administración. No hay una elección global excluyente entre «paciente» y «cuidador».
- Lecturas personales con sesión y permisos en base; administración y aprovisionamiento usan las excepciones acotadas de servidor descritas más abajo. Sin persistencia de datos del paciente en `localStorage`, caché offline o logs.

| Evidencia del repositorio | Implicación para CU-01 |
|---|---|
| [Layout protegido](../../app/(protected)/layout.tsx) y [sesión de personal](../../lib/scheduling/session.ts) requieren personal de un hospital activo. | El portal necesita su propio guard y layout, sin debilitar el acceso médico. |
| [Invitaciones](../../lib/admin/invitations.ts) y [su aceptación](../../app/invite/[token]/actions.ts) crean un usuario nuevo y un perfil de personal. | Reutilizar tokens y criterios de error, no la operación de alta de personal. Resolver explícitamente cuentas existentes. |
| [Recuperación de contraseña](../../lib/admin/password-resets.ts) consulta `staff_profiles`. | Agregar un recorrido de recuperación de cuidado; no asumir que el actual sirve para pacientes. |
| [Proxy de sesión](../../lib/supabase/proxy.ts) y [login](../../app/(auth)/login/actions.ts) redirigen a `/`. | Incorporar resolución de destino y retorno seguro a una invitación. |
| [Pacientes](../../supabase/migrations/202609300002_hospital_patients.sql) pertenecen al hospital; [endurecimiento](../../supabase/migrations/202609300006_schedule_hardening.sql) exige operaciones administrativas controladas. | Vincular la ficha existente por ID y exponer una proyección específica; no abrir su tabla completa al círculo. |
| [Administración](../../lib/admin/auth.ts) verifica el rol antes de usar operaciones privilegiadas. | Aplicar el mismo guard en cada lectura y acción, no solo en la página. |

Los objetos históricos `clinical_caregivers`, `clinical_tasks` y `clinical_outbox` no se reactivan ni se usan como base de membresías. Conservan su carácter histórico. Las migraciones nuevas no borran ni reformulan consultas o pacientes existentes.

## Recorridos y pantallas

### Administración del acceso

En `/admin/cuidado`, administración selecciona un hospital activo y busca una ficha por sus datos administrativos. La búsqueda no carga consultas ni estudios. Cada resultado muestra nombre, documento y nacimiento cuando están disponibles para distinguir homónimos. La elección debe ser explícita.

El detalle de acceso muestra las invitaciones pendientes, vencidas, aceptadas o revocadas y los vínculos actuales e históricos de esa ficha. Permite invitar, revocar invitación, revocar vínculo y generar o revocar un enlace de recuperación para una cuenta de cuidado habilitada.

Para invitar se pide correo normalizado, nombre del destinatario y tipo de vínculo. Si es cuidador, también relación de cuidado, quién autorizó —paciente o representante— y una referencia administrativa breve. Si es paciente, administración confirma que verificó la correspondencia entre cuenta destinataria y ficha. Actor y fecha se obtienen del servidor. No se adjunta documentación clínica o legal en CU-01.

La autorización se conserva como metadato administrativo, no en el listado del portal. La pantalla explica que habilita solo el espacio de cuidado y no la historia clínica completa. Solo administración administra miembros, incluso cuando ya existe un titular paciente.

Una invitación pendiente vigente para el mismo círculo y correo produce un conflicto recuperable: revisar o revocar la anterior. Las vencidas dejan de bloquear una nueva. Una cuenta ya vinculada activamente no recibe otro vínculo para el mismo círculo. Las restricciones se comprueban también en una transacción de base.

### Aceptación y cuenta nueva

La ruta pública es `/invite/care/[token]`, separada del alta de personal. Una invitación válida permite crear una cuenta con contraseña y confirmación, o entrar con una existente. Antes de autenticar no se muestran nombre, documento, nacimiento ni hospital del paciente; solo el propósito de la invitación y el correo destinatario enmascarado.

La contraseña nueva tiene entre 8 y 72 caracteres (12 hasta ADR-034; 72 bytes es el tope de bcrypt), debe coincidir con su confirmación y nunca se registra. El correo de alta sale de la invitación; el formulario no puede reemplazarlo. Se conserva el patrón actual de alta administrativa sin SMTP. Poseer el enlace no verifica por sí solo la identidad civil del destinatario; esa comprobación se registró al invitar.

La creación en Auth y la aceptación en Postgres no son una transacción global. Hasta completar la aceptación no existe acceso al paciente. Si se creó la cuenta pero se perdió la respuesta, iniciar sesión y aceptar la invitación pendiente debe permitir recuperar el recorrido. No se borra una cuenta tras un resultado incierto ni se elimina un usuario preexistente para «reintentar».

### Aceptación con cuenta existente

Una cuenta existente debe autenticarse con sus credenciales actuales. La aceptación compara el correo de Auth, normalizado con `trim` y minúsculas, con el destinatario. No se confía en metadatos editables del cliente ni se modifican contraseña, perfil profesional o membresías anteriores.

Si una persona abre el enlace con otra cuenta, puede cerrar esa sesión y volver al mismo enlace, sin aceptar ni consumir la invitación. No se ofrece restablecer una contraseña existente desde una invitación. Una cuenta nueva fallida por correo ya registrado recibe un mensaje genérico y la alternativa de iniciar sesión; no se publica un servicio de consulta de existencia de correos.

Aceptar bloquea la invitación y el círculo en la transacción, comprueba vigencia, hospital activo, correo y restricciones de titularidad; crea el perfil de cuidado si falta, el vínculo y la auditoría, y consume la invitación. La aceptación repetida por la misma cuenta devuelve el mismo resultado si el vínculo sigue activo. Un enlace aceptado no vuelve a crear un vínculo y no puede restaurar uno revocado.

### Portal de cuidado

`/cuidado` muestra la lista de pacientes vinculados a la cuenta. Cada entrada indica nombre, hospital y «Mi cuidado» o «Cuido a…», según el vínculo. Incluso con un solo paciente se muestra la lista; no se selecciona otro contexto silenciosamente. Al elegir se abre `/cuidado/[circleId]`.

El detalle muestra nombre, nacimiento cuando exista, hospital, tipo de vínculo propio y confirmación de que el acceso está habilitado. Ofrece volver a la lista, cambiar al ámbito de trabajo cuando corresponda y cerrar sesión. No muestra tarjetas vacías de medicación o futuras funciones. Una cuenta sin vínculos activos muestra «No tenés accesos de cuidado habilitados» y la indicación de contactar a administración.

CU-01 no enumera otros integrantes, sus correos ni sus parentescos. Tampoco permite crear, renombrar o borrar pacientes, aunque el titular sea quien inició sesión.

### Recuperación y revocación

La recuperación se inicia exclusivamente en administración para una cuenta de cuidado con al menos un vínculo activo en un hospital activo. Se genera `/reset-password/care/[token]`; no envía correo. El enlace permite cambiar la contraseña global de esa cuenta, no sus permisos. La interfaz administrativa aclara ese alcance cuando la cuenta también tiene acceso de personal.

Revocar un vínculo surte efecto en cada lectura o acción posterior aunque la sesión siga abierta. No hace `ban` de la cuenta ni revoca sus demás vínculos. Desactivar un hospital impide leer los círculos de ese hospital y aceptar sus invitaciones; no afecta los de otros hospitales. La desactivación global de Auth conserva su efecto sobre toda la cuenta.

El portal revalida al navegar, volver al foco, recuperar conexión y cada 15 segundos mientras está visible. Ante revocación elimina el contexto visible y vuelve a la lista. Ante fallo de verificación oculta los datos del paciente y muestra reintento; no conserva una pantalla que parezca autorizada indefinidamente. El servidor es la barrera de acceso; el sondeo solo actualiza la vista. Revocar no retira información que alguien ya vio o copió.

## Datos y permisos

Crear migraciones aditivas posteriores a las actuales, con estas entidades separadas del dominio médico. No agregar tablas de indicaciones, observaciones o bienestar en CU-01.

| Entidad | Contenido y restricciones |
|---|---|
| `care_profiles` | `user_id` como PK/FK a Auth, nombre visible y fechas. No contiene rol hospitalario ni datos del paciente. Se crea al aceptar la primera invitación; nuevas invitaciones no sobrescriben el nombre. |
| `care_circles` | ID, `patient_id` único, `hospital_id`, creador y fecha. FK compuesta a paciente/hospital. Identidad del círculo inmutable. Se crea de forma idempotente al preparar la primera invitación. |
| `care_invitations` | ID, círculo, correo normalizado, nombre, tipo `patient`/`caregiver`, relación, comprobación/autorización administrativa, creador, hash de token, vencimiento y aceptación/revocación. Token hash único. Estado pendiente único por círculo/correo y una invitación pendiente de titular por círculo. |
| `care_memberships` | ID, círculo, cuenta, tipo, invitación de origen, fecha de alta y revocación. Un vínculo activo por círculo/cuenta y un titular activo por círculo. Una invitación origina a lo sumo un vínculo. Tipo, círculo y cuenta inmutables; la revocación queda registrada. |
| `care_password_resets` | Cuenta de cuidado, hash único, creador, vencimiento, estado y fechas. Un reset pendiente o en proceso por cuenta. Sin FK a `staff_profiles`; no modificar la tabla de resets de personal. |
| `care_access_operations` | Actor, ID de operación, tipo, hash del pedido y resultado mínimo con IDs. Reconcilia reintentos administrativos; no almacena el token crudo ni el cuerpo con datos personales. |
| `care_access_audit` | Actor, fecha, acción e IDs de las entidades afectadas. Solo metadatos, sin correo, nombre, autorización libre, contraseña, token o contenido clínico. |

Las claves foráneas no borran en cascada historia de accesos. No hay borrado de fichas o cuentas desde este módulo. Un nuevo vínculo tras revocación crea un registro histórico diferente, no borra la revocación anterior.

Los estados de invitación son `pending`, `accepted`, `revoked` y `expired`. Una pendiente con `expires_at` anterior al momento actual ya se considera vencida, aunque ninguna tarea de mantenimiento se haya ejecutado. La transacción que crea una nueva invitación marca como `expired` las pendientes ya vencidas antes de evaluar exclusividad. La aceptación siempre compara también el vencimiento.

### Matriz de acceso efectiva en CU-01

| Actor | Permitido por el nuevo módulo | Denegado por el nuevo módulo |
|---|---|---|
| Anónimo | Apertura limitada de enlace válido; alta o reset mediante su token. | Listar pacientes, círculos, perfiles o membresías. |
| Paciente/cuidador | Perfil propio, vínculos activos y proyección mínima de cada paciente autorizado. | Tablas clínicas completas, otros círculos, otros miembros y toda gestión de acceso. |
| Médico o secretario sin rol admin | Su ámbito vigente y sus vínculos personales si los tiene. | Invitar o revocar por ser personal; usar pertenencia hospitalaria como membresía de cuidado. |
| Administrador | Buscar identidad administrativa y gestionar invitaciones, vínculos y recuperación. | Tratamiento, diario, documento clínico o bienestar por el solo rol admin. Si también es médico, conserva únicamente el acceso clínico que ya le corresponde. |

Las tablas nuevas tienen RLS y privilegios explícitos. El usuario ordinario no puede insertar, actualizar ni borrar membresías/invitaciones, cambiar su tipo de vínculo o consultar hashes. No se agrega una policy amplia a `patients`, `consultations`, `voice_sessions`, `voice_revisions` o Storage para permitir el portal.

La lectura del portal usa RPC cerradas `SECURITY DEFINER`, con `search_path` vacío, selección explícita de columnas y comprobación interna de `auth.uid()`, membresía vigente, existencia del perfil y hospital activo. Revocar ejecución de `public` y `anon`; otorgar solo las funciones de lectura correspondientes a `authenticated`. El cliente web de lectura usa la sesión normal; no service role.

Las consultas y acciones administrativas verifican `getCurrentUser()` e `isCurrentUserAdmin()` en cada petición. Después usan el cliente privilegiado ya existente únicamente para la proyección administrativa y operaciones de acceso. Las RPC de gestión/provisión se conceden solo a `service_role`, no a `authenticated`; reciben el actor que el servidor verificó, nunca un `actorId` libre del navegador. No se usa esta excepción en `/api/care/*` de lectura. Mantener el bootstrap admin local existente; en las pruebas se cubre también `admin_users` como autoridad persistente.

## Interfaces y organización

Crear contratos de cuidado independientes en `lib/care/`, con Zod estricto y tipos compartidos por servidor y cliente. No incorporar comandos de cuidado a `commandSchema` de `voice.v1`.

Los contratos mínimos son:

- `CareRole`: `patient | caregiver`, asignado por vínculo.
- `CarePatientSummary`: ID de círculo y paciente, nombre, nacimiento nullable, ID/nombre de hospital y tipo de vínculo propio. No incluye documento, correo, teléfono, cobertura, diagnóstico ni datos clínicos.
- `CareSession`: identidad de cuidado propia y lista de `CarePatientSummary`. Perfil existente sin vínculos devuelve lista vacía; error de lectura no se convierte en lista vacía.
- `CareInviteInput`: ID de operación, paciente/hospital seleccionados, correo, nombre y tipo, más relación/autorización para cuidador o comprobación de identidad para paciente. El servidor contrasta hospital con la ficha y rechaza campos extra que intenten elegir creador, cuenta destino o permisos por fuera del contrato.
- Comandos administrativos discriminados para crear/revocar invitación, revocar membresía y crear/revocar reset. Todos llevan ID de operación; reusar el ID con otros datos es conflicto.

Correo: `trim`, minúsculas y validación de formato, máximo 320 caracteres; no normalizar puntos o alias del proveedor. Nombre: 2 a 120 caracteres. Relación: 2 a 120 para cuidador. Referencia de autorización: 10 a 500 para cuidador. Comprobación de identidad obligatoriamente verdadera para titular. Fechas y actor se derivan del servidor. Búsqueda administrativa: texto máximo de 100 caracteres, 20 resultados por página y cursor estable, siempre acotada al hospital seleccionado.

| Interfaz | Responsabilidad |
|---|---|
| `/admin/cuidado` | Gestión administrativa, detrás de `requireAdmin()`. |
| `POST /api/admin/care/patients/search` | Búsqueda por hospital con proyección de ID, nombre, documento/tipo/país y nacimiento. POST evita poner la búsqueda identificatoria en la URL. |
| `GET /api/admin/care/patients/[patientId]` | Identidad mínima e historial de accesos/invitaciones, sin joins clínicos. |
| `POST /api/admin/care/commands` | Operaciones administrativas estrictas y transaccionales. |
| `/invite/care/[token]` y server actions asociadas | Validar token, crear cuenta nueva o aceptar con cuenta autenticada correspondiente. |
| `/reset-password/care/[token]` y server actions asociadas | Recuperación acotada a tokens de cuidado. |
| `/cuidado` y `/cuidado/[circleId]` | Layout propio y selección/detalle mínimo autorizado. |
| `GET /api/care/session` | Perfil propio y lista autorizada; sesión ordinaria y RPC de lectura. |
| `GET /api/care/circles/[circleId]` | Proyección de un círculo, con permiso comprobado de nuevo. |

Respuestas privadas con `Cache-Control: private, no-store`. Sin sesión: 401 en API del portal. Contexto inexistente, ajeno, revocado o de hospital inactivo: mismo 404. Falta de perfil en sesión: estado de acceso no habilitado, sin inferir pacientes. Payload inválido: 400; conflicto: 409; imposibilidad de comprobar una operación o lectura: 503 con reintento. Mantener el 404 administrativo existente para quien no tiene ese rol. Las páginas públicas muestran un error genérico para enlaces no disponibles.

### Integración con sesión y navegación existentes

Separar el portal del layout de personal. Conservar `staffSession()` y `clinicalSession()` como guards de sus dominios. Agregar un resolvedor de destinos que mantenga el orden: personal activo al destino actual, administrador sin personal a `/admin`, cuenta con perfil de cuidado a `/cuidado`, y cuenta sin ninguno al estado no disponible.

El layout de personal puede redirigir una cuenta solo de cuidado a su portal, pero sus API clínicas siguen denegándola. Agregar «Mi cuidado» en el menú de personal/administración únicamente cuando exista perfil de cuidado; desde el portal permitir volver al trabajo solo si el servidor acredita ese acceso. El selector no modifica roles ni permisos.

La vuelta desde login a una invitación acepta únicamente rutas relativas del mismo origen que coincidan exactamente con `/invite/care/<token válido en formato>`. No aceptar esquemas, hosts, `//`, rutas codificadas alternativas o un `next` arbitrario. Reutilizar el mismo validador en login, proxy y retorno después de cerrar una cuenta equivocada. Sin retorno válido, usar el resolvedor anterior. Revisar también `/auth/confirm` para que una cuenta de cuidado no termine obligatoriamente en el perfil médico.

## Tokens, reintentos y resultados inciertos

Reutilizar la utilidad existente de 256 bits de entropía y SHA-256. Guardar solo el hash; mostrar el enlace crudo únicamente en la respuesta inicial de creación. Páginas de invitación/reset sin caché, sin analítica de URL, sin recursos de terceros y con `Referrer-Policy: no-referrer`. No loguear token, contraseña, búsqueda identificatoria ni cuerpo administrativo.

Las operaciones administrativas se registran y reconcilian por ID y hash del pedido en la misma transacción que el cambio y la auditoría. Una respuesta perdida no crea invitaciones o membresías extra. Si el enlace crudo se perdió, la comprobación devuelve estado e ID, sin inventar un enlace: administración revoca y genera otro explícitamente.

La aceptación con cuenta existente se ejecuta con su sesión verificada; el servicio no puede aceptar una cuenta indicada por el navegador. En alta nueva, el servidor usa exclusivamente el ID devuelto por Auth. Ante una carrera por el mismo correo se ofrece iniciar sesión; nunca se usa el hecho de conocer el correo para cambiar la contraseña de una cuenta.

La aceptación y revocación usan bloqueos compatibles sobre la invitación y el círculo. Si la revocación gana, no se crea acceso. Si la aceptación gana, revocar la invitación ya aceptada informa ese estado y remite a revocar la membresía; no dice que el acceso fue retirado cuando no lo fue.

Para reset se usan `pending`, `processing`, `used`, `revoked` y `failed`; el vencimiento se comprueba por fecha incluso si el estado sigue pendiente. El token pasa atómicamente de `pending` a `processing` antes de llamar a Auth. Éxito confirmado lo marca `used`; un fallo conocido lo marca `failed`; una respuesta incierta conserva `processing` y permite a administración revocar y generar otro. No devolver a pendiente después de una respuesta incierta ni usar una reversión que pueda reabrir un token revocado. Una respuesta tardía no cambia `revoked` a otro estado. Comprobar vigencia, cuenta no bloqueada en Auth y al menos un vínculo habilitado antes de consumirlo. Cambiar contraseña no crea ni reactiva vínculos; una solicitud a Auth que ya salió no puede deshacerse suponiendo que revocar el enlace la canceló.

No conservar datos de pacientes en la caché de vistas del personal ni compartir esa caché entre dominios. Un logout, cambio de cuenta o fallo de autorización elimina el estado del portal en memoria. No agregar service worker ni cola offline en esta etapa.

## Secuencia de implementación de CU-01

1. Añadir contratos, migración y pruebas SQL de restricciones, lectura autorizada, aceptación, revocación e idempotencia. Probar con dos hospitales y datos ficticios antes de montar pantallas.
2. Añadir servicios de gestión administrativa y aprovisionamiento; cubrir cuenta existente y resultados inciertos sin modificar el alta de personal.
3. Añadir administración de cuidado y enlaces públicos de aceptación/reset. Resolver navegación de login y cuenta con más de un ámbito.
4. Añadir portal mínimo, revalidación de acceso y estados vacíos/error. Sin botones de próximas etapas.
5. Ejecutar pruebas integrales y regresión médica, registrar evidencia y actualizar [estado](ESTADO.md). No avanzar a CU-02 dentro de esta entrega.

## Pruebas y aceptación

### Base de datos y autorización

- [x] Dos hospitales y al menos dos pacientes con nombres iguales; ningún vínculo se resuelve por nombre.
- [x] Titular y cuidador acceden a la proyección permitida; una tercera cuenta no puede inferir ni leer el círculo cambiando IDs.
- [x] Una cuenta puede ser titular de una ficha y cuidadora de otra, incluso con vínculo explícito en otro hospital; no puede listar pacientes de esos hospitales.
- [x] Médico y secretario no administradores no crean/revocan vínculos, ni llamando directamente a RPC o PostgREST.
- [x] El administrador gestiona identidad/accesos sin recibir contenido clínico en ninguna respuesta nueva.
- [x] No hay grants ni policies nuevas que abran pacientes completos, documentos confirmados, borradores, audio o Storage a cuentas de cuidado.
- [x] Dos aceptaciones concurrentes no duplican perfiles o miembros; dos titulares compiten bajo una restricción de base.
- [x] Invitación vencida, revocada o de hospital inactivo no concede acceso; invitación aceptada no restaura membresía revocada.
- [x] Revocación deniega con la misma sesión y token JWT de antes; otra membresía de esa cuenta continúa disponible.
- [x] Hospital desactivado bloquea sus círculos, conservando otros vínculos. Revocar cuidado no hace ban de Auth ni altera roles de personal.
- [x] Reintento de operación produce el mismo cambio; mismo ID con otro pedido da conflicto; auditoría se escribe una vez.
- [x] Perfil, nombre y fecha del vínculo no permiten cambiar cuenta, círculo o rol por escrituras directas.

### Navegador y ciclo de cuenta

- [x] Crear invitación, copiar, aceptar como cuenta nueva, iniciar sesión, abrir el paciente y cerrar sesión.
- [x] Aceptar otra invitación con cuenta existente sin cambiar su contraseña; repetir con cuenta médica y cuenta admin que además usan cuidado.
- [x] Cuenta equivocada puede salir y volver al enlace; no se consume la invitación ni aparecen datos del paciente antes de autenticar.
- [x] Alta en Auth exitosa y fallo posterior recuperable mediante login y aceptación pendiente; no se elimina ninguna cuenta tras un resultado incierto.
- [x] Recuperación de contraseña para cuenta solo de cuidado y cuenta con varios ámbitos; token usado/revocado/vencido e incertidumbre de Auth no se reutilizan ni restauran accesos.
- [x] Revalidación retira datos después de revocación; error de red muestra imposibilidad de verificar, sin mostrar «sin pacientes» como si la lectura hubiese sido exitosa.
- [x] Cambiar de paciente o cuenta no muestra datos anteriores. Atrás/adelante y vuelta al foco revalidan permisos.
- [x] Ningún retorno de login acepta una URL externa; una cuenta de cuidado no queda en un bucle entre `/`, `/login` y `/cuidado`.
- [x] Listado sin vínculos, error de lectura, carga, enlace no disponible y conflicto tienen estados visibles y recuperables.
- [ ] Verificar teclado, lector de pantalla y anchos 320, 390 y 1440 px. No afirmar prueba de iPhone físico por emulación. **Parcial:** teclado, axe, árbol accesible y los tres anchos comprobados; no se dispuso de lector de pantalla real. Límite registrado en ESTADO.md.
- [x] Documentar la correspondencia entre pantallas del HTML y rutas de CU-01, incluyendo las adaptaciones por acceso y alcance.
- [x] Comparar capturas del HTML y de la implementación a los mismos anchos, y verificar formularios, navegación, selección y modales aplicables. Registrar diferencias justificadas y límites de verificación.

### Regresión y evidencia

Crear pruebas unitarias/contratos en `scripts/check-care-access.mjs`, SQL en `supabase/tests/care_access.sql` y navegador en `scripts/check-care-access-browser.mjs`, siguiendo los patrones existentes. Solo servicios simulados para errores de Auth y datos ficticios en Supabase local; ningún SMS, correo, API paga o cuenta real.

La verificación prevista incluye `npm run lint`, `npm run build`, `npm run test:voice`, los nuevos checks de cuidado y `node scripts/check-hospitals.mjs`. La regresión navegada recorre login de médico/secretaría/admin, nueva consulta manual, confirmación, historial/PDF y agenda. Distinguir pruebas SQL con rollback, navegador y cualquier servicio simulado. Los scripts nuevos deberán rechazar destinos remotos por defecto.

No ejecutar un reset general para aplicar la migración de CU-01 sobre un entorno de desarrollo con datos. Las migraciones históricas de `voice.v1` tienen requisitos propios; no repetirlas para instalar este módulo. Verificar la migración nueva sobre el esquema local vigente y también sobre una base de prueba creada mediante el procedimiento documentado del proyecto.

## Activación y entrega

La migración agrega tablas y funciones; no modifica las filas de personal, pacientes, consultas o agenda. La UI se despliega después de instalar la migración correspondiente en el destino autorizado. Si falta capacidad del servidor, no simular un portal operativo.

La entrega local conserva evidencia funcional y de comparación de UI/UX con el HTML, además del estado de instalación por entorno. Un despliegue remoto se ejecuta como trabajo separado, con comprobación de permisos, aceptación, revocación y regresión en ese destino. No basta con que el build pase para declarar el acceso seguro o disponible.

Si se retira la UI, no borrar las tablas ni la historia de accesos. Para deshabilitar efectivamente el acceso ya otorgado, administración revoca los vínculos del alcance correspondiente; ocultar un menú no revoca permisos. No detener ni revertir el flujo médico para desactivar el módulo de cuidado.

CU-01 queda terminado cuando los recorridos y pruebas anteriores tienen evidencia y las limitaciones están registradas. Cargar tratamientos, incorporar IA o empezar CU-02 requiere tomar ese siguiente segmento como trabajo explícito.
