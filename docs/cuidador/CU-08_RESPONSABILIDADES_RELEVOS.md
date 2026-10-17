# CU-08 — Responsabilidades y relevos

Plan previo al código, 17/10/2026. Base limpia `main`, HEAD `5daee97e833615491d7e824c7ccf4da0a4a49305`. CU-07 publicado; no se repite. La autorización inicial fue exclusivamente local, sin reset, Cloud, push, proveedores, mensajes ni CU-09. La publicación autorizada posteriormente se registra en el cierre y en [PUBLICACION.md](evidence/cu-08/PUBLICACION.md).

## Unidad, tiempo y significado

Una responsabilidad de coordinación por **organización CU-03**, vinculada a su círculo/paciente, indicación y revisión exacta. No modifica pauta, ocasiones ni declaraciones. Permite repartir organizaciones entre integrantes y relevar a quien coordina una de ellas. No incluye reparto por posiciones de una misma organización ni turnos laborales.

Al asumir/proponer se elige un último día inclusivo, hoy a hoy+30 en la zona IANA de la organización. El servidor obtiene el límite exclusivo al comienzo del siguiente día local (no medianoche UTC); nunca excede el fin de la organización. Vigencia desde la aceptación técnica hasta el primero de: límite elegido, cierre efectivo CU-07, pérdida de acceso, renuncia o relevo aceptado. Inicio real es el máximo entre aceptación e inicio local de organización. No se atribuyen obligaciones anteriores a la aceptación. Horas/intervalos/DST de ocasiones permanecen en el motor CU-03. La coordinación de días sin hora empieza en el instante de aceptación: no atribuye retrospectivamente el día completo. Las condicionales permiten coordinar la atención a esa pauta, sin generar ocasiones ni obligación periódica. Si no existe organización, el portal remite a organizar explícitamente.

Una propuesta vence a las 48 horas o al fin de alcance/cierre, lo primero. En una organización puntual también termina al finalizar su día local; aceptar después exige otra revisión de organización, no reasignar el pasado. El vencimiento es calculado en servidor y visible sin depender de cron. El instante se toma después de esperar bloqueos. No hay prórroga automática.

## Actores y permisos

Paciente y cuidadores habilitados tienen las mismas facultades. Cualquier miembro puede proponer a otro miembro habilitado del círculo cuando no hay responsable, o asumir para sí tras revisión. Solo el destinatario exacto acepta/rechaza. Solo el proponente retira su propuesta pendiente. Solo el responsable aceptado propone relevo o renuncia; nadie cancela el compromiso de otro. Una sola propuesta pendiente por organización impide propuestas/asunciones incompatibles. Para cambiar destinatario, su autor cancela y propone nuevamente.

Mientras espera un relevo, el responsable anterior continúa hasta el fin de su vigencia. Rechazo/cancelación no lo liberan. Aceptación transfiere atómicamente desde ese instante, conservando el mismo límite final; nunca revive un compromiso vencido. Renunciar cancela también su relevo pendiente y deja explícitamente sin responsable. Una propuesta inicial no equivale a aceptación. Abrir, escuchar, registrar o esperar no acepta.

Administración mantiene gestión de acceso sin contenido nuevo; secretaría y médicos sin membresía propia no coordinan. Asignar no concede acceso. Invitaciones/contactos quedan fuera. Proyección de integrantes: ID de membresía, nombre visible, rol paciente/cuidador, habilitación y marca de vínculo propio. Sin correo, autorización administrativa, rol laboral, otros pacientes, motivos de bloqueo ni dispositivos. Homónimos se distinguen por referencia persistida visible.

## Cambios e historia

Membresía revocada nunca hereda por una membresía nueva de la misma cuenta. Se conserva el vínculo exacto. La baja de cuenta/hospital invalida compromisos y propuestas existentes; rehabilitar no los revive. Eventos técnicos de pérdida de acceso capturan instante sin motivo privado y sin tomar bloqueos de coordinación. Revocación/inhabilitación no es incumplimiento.

El cierre efectivo mínimo CU-07 y suspensión/archivo impiden coordinar una fuente no vigente aunque hubiera cierre futuro. Cambio de nota sin cambio de pauta conserva la fuente exacta de organización: no comparar ciegamente con versión más reciente. Nueva organización empieza sin responsable. Historia inmutable, eventos ordenados por versión, autor/membresía/nombre/fecha de cada transición. Estado operativo se deriva de eventos, acceso y límites; los eventos históricos no se reescriben por cambios posteriores.

Resultados conservan su secuencia única CU-03, autor real, precisión, fecha referida y correcciones. La coordinación muestra períodos aceptados e historia junto a seguimiento; no afirma quién ejecutó físicamente la acción ni atribuye falta de registro a una persona. Los compromisos no crean done/not_done ni novedades automáticas. Observaciones explícitas usan Novedades compartidas, sin nota privada adicional.

## Resúmenes y avisos

Decisión mínima: **ningún dato de coordinación se agrega automáticamente al resumen médico**. Compromisos y relevos quedan en historia del círculo; si una observación es pertinente, un integrante registra una novedad y la selecciona explícitamente en CU-04. Resúmenes v1/v2, cortes, indicadores y documentos guardados permanecen exactos; cambios de coordinación no activan su detector de fuentes. No se requiere un contrato v3 ni cambios en prompts médicos.

Avisos siguen siendo personales por organización/dispositivo CU-06. Asumir/relevar no modifica consentimiento, horarios, elegibilidad ni dispositivos. Se conserva el acceso al recorrido de avisos propio. Las cancelaciones existentes por declaración/acceso/fuente permanecen. No hay canal externo de propuestas ni promesa de envío.

## Persistencia y concurrencia

Migración aditiva: eventos de coordinación, recibos y eventos técnicos de pérdida de acceso. RLS y ausencia de grants directos; RPC acotadas lectura/comando/recibo con sesión ordinaria. Comando estricto con operación UUID, organización, fuente exacta, versión esperada, acción, destinatario nullable, último día nullable y revisión explícita. Actor/nombres/fechas/aceptación provienen de sesión/servidor. Misma operación/cuerpo devuelve recibo; otro cuerpo, conflicto. El recibo prueba el acto pasado, no su vigencia actual.

Orden: círculo → hospital → cuentas participantes ordenadas por UUID → membresías → indicación/organización → evento/recibo. Revalidar después de esperar. Pérdidas de acceso no toman círculo desde triggers de cuenta/hospital para evitar invertir orden. CU-06 configuración→trabajos permanece intacto y CU-08 no toma esos locks. Resumen/resultado y coordinación serializan en círculo sin unir sus filas ni cambiar denominadores.

Lectura acotada por organización; directorio y lista de estados para descubrir propuestas. Historia con límite explícito y paginación si es necesario; nunca presentar truncamiento como historia completa. Origen, cuerpo limitado, errores sin contenido sensible, private/no-store. Destinatario dado de baja: 409 comprensible, sin tratarlo como pérdida de acceso del actor. UI conserva comando incierto para reintentar/consultar recibo, conflicto exige revisar nuevamente.

## UI y referencia

HTML original `el HTML de referencia de la CEO` disponible; copia legible sin imágenes `/tmp/cu08-cuidador-readable.html`. PDF leído localmente. Patrones inspeccionados: card/c-dark, inp, acc, navegación y selector final, renderIndicaciones, renderHabitos final y compartirConFamiliar con modal/destinatarios. El original comparte contactos/texto por canales externos, pero no acredita aceptación ni relevo; controles CU-08 son adaptaciones nuevas de tarjetas/formularios/revisión, no réplicas de un flujo existente.

Integrantes/propuestas accesibles desde Inicio, coordinación dentro del seguimiento de la organización y junto a ocasiones. Conserva DM Sans/Syne locales, paleta lavanda, controles grandes y navegación. Confirmación explícita revisa paciente, fuente, persona, alcance, vigencia y efecto. Cerrar no guarda. Sondeo conserva selección/foco; incertidumbre oculta/bloquea contenido; contexto nuevo descarta borradores/respuestas tardías. Revalidar destinatarios sin borrar selección silenciosamente. Escucha CU-05 explícita, segmentada/cancelable y sin proveedor remoto.

## Ejecución y aceptación

1. Contrastar contratos efectivos, completar referencia aislada con datos ficticios/red bloqueada.
2. Contratos/API/RPC/tablas y pruebas locales con fixtures nuevas, sin credenciales en evidencia.
3. UI integrada y recuperación de fallos; recorrido A propone/B acepta/A declara/B releva/A acepta; misma ocasión/resultado, historia y snapshots conservados.
4. Probar permisos, bajas con mismo JWT y nueva membresía, fuente/cierres/notas, idempotencia, carreras con transacciones bloqueadas, condicionales/fechas/DST, v1/v2 y avisos sin efectos.
5. Lint/build, generadores, SQL y regresiones pertinentes CU-01–07/voice; inspeccionar scripts y redirigir toda salida nueva a evidence/cu-08.
6. Capturas comparadas 320/390/1440, teclado/foco/Escape/textos largos/homónimos/axe. Emulación no acredita dispositivos ni lectores físicos.
7. Cierre con evidencia real y límites, operación/recuperación, ESTADO/índices y traspaso CU-09 sin implementarlo.

Entorno: app 3125, API 55321, DB 55322; runner normal limpia claves y desactiva proveedores. Publicación futura separada: primero lector de ocasiones compatible con la propiedad opcional `coordination`, luego migraciones nuevas y UI/API, sin retirar lectores de resúmenes v1/v2. Recuperación aditiva; nunca borrar historia ni relajar permisos. Pendientes externos CU-05/CU-06 conservados.

## Implementación efectiva

Se implementaron directorio/propuestas desde Inicio, revisión modal y coordinación dentro de cada organización. `lib/care/coordination.ts` define contratos; ruta `coordination` usa sesión ordinaria; eventos, recibos y pérdidas de acceso privados se operan solo mediante RPC. API con 8 KiB, origen y no-store; UI sin almacenamiento persistente. Recibos conservan UUID/cuerpo tras resultado incierto y conflictos exigen revisión nueva. Sondeo exitoso no desmonta formularios.

Cinco migraciones aditivas, inicialmente **locales** `202610170008`–`012`: base, contrato generado, cierres/tramos efectivos, proyección junto a ocasiones y timestamp real de pérdida de membresía. Las publicadas anteriores permanecen intactas. La revisión de cierre también detecta suspensión/cambio material aunque CU-03 conservara un cierre futuro ya existente, sin modificar esa historia. Las notas/metadatos que no alteran pauta permanecen válidos.

Decisiones concretadas: directorio máximo 500 vínculos históricos y 1.000 organizaciones, error íntegro al exceder; historia 50 eventos por página con continuación; proyección de ocasión hasta 5.000 eventos por organización. Cada tramo aceptado conserva su fin efectivo por relevo/renuncia/acceso/fuente. Para días sin hora se muestran tramos que se superponen al día, con aclaración de alcance parcial; jamás se convierte el día en medianoche UTC ni se atribuye a alguien el día completo por haber aceptado después. Resultados siguen mostrando autor/fecha/precisión y correcciones independientes.

`care_follow_read` agrega una propiedad opcional de lectura `coordination`; `care_follow_occasions`, el generador y el compositor de resúmenes no cambian. **Orden de publicación cumplido por autorización posterior**: lector compatible de `occasionSchema` (`ef08970`) antes de migración 011, luego migraciones y UI/API (`928c4d8`). [Verificación de publicación](evidence/cu-08/PUBLICACION.md). Resúmenes v1/v2 se conservan y coordinación no activa su detector de fuentes. No hay prompts nuevos ni consentimiento/notificaciones por asignar.

Aceptación y comandos reproducibles en [evidencia](evidence/cu-08/README.md), [contratos](evidence/cu-08/CONTRATOS.md), [operación](evidence/cu-08/OPERACION.md) y [comparación](evidence/cu-08/CORRESPONDENCIA.md). Alcance real: Auth/Postgres y aplicación locales; errores de red/timing inyectados y Chromium emulado separados de aceptación física. CU-09 queda documentado en [su traspaso](CU-09_CONTINUIDAD.md), sin implementar. Pendientes externos CU-05/CU-06 conservados.

## Cierre local

Recorrido persistido con dos cuentas completado: propuesta, aceptación, declaración de otra persona y relevo. Pasaron ocho grupos de motor, diez de carreras reales y siete de bordes CU-08; 23 regresiones de contratos/SQL, siete de navegador y motor/carreras CU-07 (11 + 5). La prueba navegable propia cubre recuperación de respuesta perdida, foco/selección durante sondeo, conflictos y aislamiento de contexto, con capturas a 320/390/1440. Resultados y límites están en la evidencia enlazada. La revisión visual y hablada distingue vencimiento de propuesta de fin del compromiso. Tres controles adicionales verifican rechazo frente a aceptación bloqueada, paginación de 68 transiciones y actualización del fin efectivo en páginas anteriores tras un relevo.

Implementación local cerrada. Posteriormente el usuario autorizó commit, migraciones y push: CU-08 está publicado en Vercel y las cinco migraciones están verificadas en Cloud; 66 controles públicos aprobados, sin activar proveedores ni despacho. [Publicación y conservación de datos](evidence/cu-08/PUBLICACION.md). La aceptación física/externa sigue pendiente; CU-09 solo tiene traspaso documental.
