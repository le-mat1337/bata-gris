# CU-03 — Ocasiones y organización diaria

Plan escrito antes del código, 14/10/2026. CU-01/CU-02 publicados se conservan; árbol inicial limpio. La autorización inicial limitó la entrega al entorno local. La aceptación quedó registrada en [evidence/cu-03](evidence/cu-03/README.md); el usuario autorizó posteriormente migraciones Cloud, commit y push, documentados en [PUBLICACION.md](evidence/cu-03/PUBLICACION.md).

## Recorrido y apariencia

Entrar, seleccionar ficha/hospital, abrir una indicación revisada, organizar seguimiento, revisar fuente y próximas ocasiones, confirmar, consultar Hoy/historial, declarar resultado, consultar historia y corregir/retirar. Se extiende el portal existente con DM Sans/Syne locales, tarjetas lavanda, marcas circulares, barra de cobertura y siete días seleccionables. Referencia directa: habitos-lista, renderHabitos, renderIndicaciones/indCheckin, habToggle, habRacha/habAdherencia y selector/navegación finales del HTML de la CEO. El PDF aporta contexto del prototipo separado, que no se conecta.

No se usan catálogos independientes, separación automática de texto, marcas diarias únicas, porcentajes desde creación, rachas clínicas ni localStorage. Las tarjetas representan ocasiones; la barra mide declaraciones registradas, no adherencia verificada. Comparar 320, 390, 1440 con original aislado y datos ficticios.

## Programación y calendario

Cada programación inmutable referencia indicación y versión exacta. La persona declara zona IANA, fecha de inicio de seguimiento (distinta del inicio del tratamiento), fin inclusivo opcional y modalidad. Inicio explícito, sin retrospectiva automática. Pautas admitidas: puntual (una fecha), diaria (1–3 posiciones distintas, horas HH:mm o momentos libres), semanal (días ISO 1–7), intervalo (1–168 horas transcurridas y ancla absoluta explícita), condicional (ninguna obligación hasta declarar condición ocurrida). Texto desconocido/personalizado se estructura manualmente; recomendaciones sostenidas pueden permanecer sin programación. No se inventan datos clínicos.

El fin conocido del tratamiento limita el seguimiento. No prolongar una duración por suspensión. Dos veces/día nunca se convierte en cada 12 h. Momentos sin hora conservan solo fecha/etiqueta; pasan a sin registro al terminar el día local. Horas locales pasan a sin registro al pasar su instante; futuro sigue pendiente. Zona de navegador no altera calendario.

Generación derivada en Postgres, rangos de hasta 31 días y una programación por consulta; lista paginada de programaciones. Identidad: programación + fecha + posición (intervalos: índice desde ancla). No hay generación infinita ni dependencia de abrir la app. Historial de resultados se almacena separado. Condiciones ocurridas tienen una ocasión persistida por declaración explícita con UUID e instante o día conocido.

Horas locales inexistentes/ambiguas: no se desplazan ni duplican. Se muestran como canceladas por anomalía de calendario, requieren reorganización explícita para ese día; no admiten marca. El intervalo absoluto atraviesa DST sin cambiar duración. Anclas se ingresan con offset explícito. El servidor es autoridad; preview usa el mismo generador que lectura/escritura.

## Cambios e historia

Se conserva programación original y cierre separado con instante técnico explícito, motivo y versión que produjo el cierre. Correcciones relevantes: medicación completa, texto recibido y tipo. Cambiar nota, adjunto, fuente/profesional/fecha declarados no altera frecuencia ni cierra seguimiento; la referencia anterior permanece exacta. Trigger al insertar revisión CU-02 cierra programaciones ante cambio relevante, suspensión o archivo, incluyendo RPC existentes. Fecha de efecto de esos comandos: instante de confirmación del servidor, mostrado en interfaz; no se admite efecto retroactivo implícito. Para momentos sin hora, un cierre durante el día conserva ese día; efecto desde día siguiente. Horarios posteriores al cierre se cancelan. Nuevas programaciones empiezan como mínimo al día siguiente cuando reemplazan otra: evita duplicar posiciones sin hora o mover retrospectivamente obligaciones. Reanudación requiere nueva programación, nuevo inicio/ancla y revisión; nunca rellena suspensión.

Ocasiones posteriores al cierre aparecen canceladas separadas, conservando resultados si existieran. Una ocasión pasada válida admite registro tardío aun con indicación suspendida/archivada. No hay borrado de registros. Una revisión de resultado agrega fila con versión, autor y fecha técnica del servidor; resultado vigente único por identidad. Retirar agrega resultado null, conserva historia y vuelve a pendiente/sin registro según tiempo.

## Operaciones y permisos

Reutilizar care_instruction_access, bloqueo círculo → hospital → cuenta → indicación; revisar acceso bajo bloqueo, compatible con CU-01/CU-02. RPC públicas acotadas: listado/lectura, preview, activar, registrar/retirar/condición y recibo. Contrato Zod estricto espejado como JSON Schema SQL; rechazar autor, círculo alternativo y versión adulterada. RLS; sin escrituras directas, sin service role en producto. Error genérico de recurso ajeno, respuesta privada no-store, origen y cuerpo 64 KiB. Auditoría técnica guarda IDs/acción/fecha, sin notas.

Operaciones con UUID, hash, actor y recibo; mismo cuerpo reintenta sin duplicar, distinto cuerpo conflicto. Registro usa expectedVersion; dos familiares no pisan resultado. Resultado incierto conserva comando en memoria, ofrece comprobar recibo/reintentar mismo comando, no afirma fracaso. Conflicto exige volver a consultar y revisar explícitamente. No cola offline ni autosave. Portal mantiene formulario al sondeo, oculta/inert ante permiso incierto y descarta al salir/cambiar contexto; respuestas tardías ignoradas. Hoy se actualiza con reloj de zona del seguimiento y al foco sin desmontar edición.

## Declaraciones e indicadores

Realizada/no realizada son declaraciones. Se conserva precisión día o instante; no se inventa hora si se conoce solo día, ni se admiten hechos futuros. Nota opcional acotada a ocasión, no diario ni envío médico. Marca rápida se llama «Realizada ahora» y conserva instante explícito. Corrección/retirada revisadas y versionadas.

Por período: previstas aplicables, realizadas declaradas, no realizadas declaradas, sin registro, pendientes futuras y canceladas. Cobertura = resultados vigentes / ocasiones aplicables en fechas mostradas; canceladas y condiciones no declaradas fuera del denominador. Denominador cero: sin ocasiones. Sin promediar porcentajes de pautas, sin racha clínica ni resumen mensual/exportación.

## Validación y activación

Pruebas de contratos, generación SQL con reloj pasado explícito en helpers privados, fechas inclusivas/bisiestos/DST, intervalos, solapamiento, historial, concurrencia, idempotencia, CU-02 y permisos reales. Navegador con Auth/Postgres locales: dos cuentas, respuesta perdida inyectada, foco/sondeo, revocación, historial, cambio de contexto, capturas/axe/teclado. Regresión CU-01/CU-02, voice.v1, hospitales, agenda; resultados nuevos en carpeta CU-03. Scripts rechazan remotos; claves pagas vacías; ninguna base se resetea. Activación futura requiere aplicar migraciones nuevas antes del frontend, con autorización independiente. CU-04 y posteriores siguen pendientes.

## Decisiones concretadas en la implementación

- Cinco tablas nuevas: programaciones, cierres inmutables, condiciones declaradas, revisiones de resultado y recibos/auditoría técnica. No se materializan obligaciones periódicas: `care_generate` deriva identidad y calendario, `care_follow_occasions` reúne cierre e historia. Las condiciones sí se materializan al declararse; no existen antes.
- API única `/api/care/circles/[circleId]/follow-up`: GET listado paginado (100), GET programación/rango (31 días), GET recibo; POST preview/activate/record/condition. `lib/care/follow-up.ts` y contrato SQL generado. Los helpers internos no tienen permiso de ejecución para roles de aplicación; tablas sin lectura/escritura directa. Cada RPC pública vuelve a comprobar acceso.
- `expectedVersion` de organización es la cantidad de programaciones históricas de esa indicación, comprobada bajo bloqueo. Evita que dos personas reemplacen organizaciones que no vieron. Para declaraciones es la versión del resultado de esa ocasión. `sourceVersion` siempre referencia la revisión exacta de CU-02; se exige que siga vigente al activar.
- Frecuencias estructuradas conocidas se comprueban también en SQL: una/dos/tres ocasiones no se intercambian con intervalos, ni cada 8 con cada 12. Una pauta personalizada/general puede estructurarse manualmente después de elegir explícitamente modalidad y revisar; ninguna frecuencia se activa por defecto. Si hay duración en días pero falta inicio/fin de tratamiento, se explica el faltante y se conserva como referencia.
- La zona IANA se confirma explícitamente; una indicación conserva esa zona en sus reemplazos. No hay edición de zona ni excepciones individuales a la programación en esta entrega. Horas ambiguas/inexistentes permanecen visibles canceladas; no se elige un offset por la persona. Para intervalos, el ancla incluye offset explícito y debe caer en el día local de inicio.
- Reemplazos requieren fecha posterior a hoy y a los inicios ya existentes. El cierre por reemplazo es a medianoche del nuevo inicio, de modo que los momentos sin hora de ese día pertenecen solo al nuevo plan. Un cierre CU-02 durante el día conserva momentos sin hora de ese día porque no se conoce su instante; cancela días posteriores y horas posteriores al cierre. La UI de CU-02 explica el efecto al registrar cambios de estado.
- La pantalla empieza en Hoy de la programación seleccionada; permite elegir indicación/versión, fecha y siete días recientes. Los indicadores son **de esa programación**, con período visible, no un promedio del paciente ni un resumen médico. No hay rachas. La fecha se vuelve a calcular al revalidar acceso/foco y cada 15 segundos, sin desmontar formularios; las lecturas anteriores se invalidan al cambiar fecha/programación/contexto.
- Un resultado sobre una ocasión que luego se cancela se conserva y puede corregirse; una cancelada sin resultado no admite nuevas marcas. Las correcciones de ocasiones pasadas no necesitan reactivar una indicación suspendida/archivada. La retirada es una revisión con resultado null y conserva versiones previas.

Ver [evidencia y repetición](evidence/cu-03/README.md), [correspondencia visual](evidence/cu-03/CORRESPONDENCIA.md) y [publicación autorizada](evidence/cu-03/PUBLICACION.md). CU-04 y los demás segmentos permanecen pendientes; el [traspaso CU-04](CU-04_CONTINUIDAD.md) prepara una nueva sesión sin implementarlo.
