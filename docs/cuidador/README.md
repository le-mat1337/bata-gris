# Integración del cuidado cotidiano en BataGris

Este paquete define la incorporación de pacientes y cuidadores al proyecto actual. La primera prioridad es dar continuidad a las indicaciones entre consultas; la segunda es compartir el cuidado y preservar un espacio personal de bienestar.

**Estado al 19 de octubre de 2026:** CU-00 está documentado; CU-01 y CU-02 están implementados y publicados. CU-02 incorpora carga manual revisada, historial, mantenimiento y adjuntos privados, con pruebas integrales locales, dos migraciones verificadas en Supabase Cloud y comprobación pública del despliegue Vercel. Su publicación fue autorizada expresamente después de la aceptación local. [Estado, evidencia y recorrido](ESTADO.md). CU-03 también está **implementado y publicado**, con aceptación local, sus migraciones verificadas en Cloud y comprobación pública de Vercel: [plan](CU-03_SEGUIMIENTO.md) y [evidencia](evidence/cu-03/README.md). La [publicación CU-03](evidence/cu-03/PUBLICACION.md) registra su cierre. CU-04 está **implementado y publicado**, con aceptación local, tres migraciones verificadas en Cloud y comprobación pública de Vercel: [plan y cierre](CU-04_NOVEDADES_RESUMEN.md), [evidencia](evidence/cu-04/README.md) y [publicación](evidence/cu-04/PUBLICACION.md). CU-05 tiene su **implementación publicada**, migraciones Cloud verificadas y Vercel READY con 43 controles públicos aprobados. El proveedor remoto sigue deshabilitado: calidad de foto y voz/dispositivos físicos permanecen pendientes de aceptación. [Publicación CU-05](evidence/cu-05/PUBLICACION.md): [plan](CU-05_FOTO_VOZ_COMPRENSION.md) y [evidencia](evidence/cu-05/README.md). CU-06 tiene [implementación publicada](CU-06_RECORDATORIOS.md), seis migraciones Cloud verificadas y 55 controles públicos aprobados. Despacho deshabilitado; entrega externa/física pendiente: [publicación](evidence/cu-06/PUBLICACION.md) y [evidencia](evidence/cu-06/README.md). CU-07 está implementado, probado localmente y publicado, con siete migraciones Cloud verificadas y 62 controles públicos aprobados: [plan efectivo](CU-07_ENTREGA_MEDICA.md), [evidencia](evidence/cu-07/README.md). CU-08 está **implementado y publicado**, con cinco migraciones Cloud verificadas y 66 controles públicos aprobados: [plan efectivo](CU-08_RESPONSABILIDADES_RELEVOS.md), [evidencia y recorrido](evidence/cu-08/README.md). CU-09 está **implementado y publicado**, con cuatro migraciones Cloud verificadas y Vercel READY: [publicación y prueba en producción](evidence/cu-09/PUBLICACION.md); [plan efectivo](CU-09_BIENESTAR_PRIVADO.md), [evidencia y recorrido](evidence/cu-09/README.md). El [traspaso CU-09](CU-09_CONTINUIDAD.md) es histórico. El [traspaso CU-07](CU-07_CONTINUIDAD.md) es histórico. El [traspaso de CU-05](CU-05_CONTINUIDAD.md) es histórico. El flujo médico vigente sigue siendo [voice.v1](../ux/VOICE_CONSULTATION.md).

## Orden de lectura

1. [CU-00 Definición de producto](CU-00_PRODUCTO.md): objetivos, actores, permisos, recorridos y relación con el producto médico.
2. [CU-01 Plan de acceso y vinculación](CU-01_ACCESO.md): primera entrega de software, decisiones técnicas, contratos y pruebas.
3. [CU-02 Indicaciones y tratamiento](CU-02_INDICACIONES.md): plan, implementación manual revisada, permisos, archivos y pruebas locales.
4. [CU-03 Seguimiento](CU-03_SEGUIMIENTO.md): organización explícita, ocasiones, declaraciones corregibles y reglas temporales; aceptación local y publicación autorizada.
5. [CU-04 Novedades y resumen](CU-04_NOVEDADES_RESUMEN.md): diario compartido, períodos reales, versiones revisadas, acceso médico explícito y exportaciones.
6. [CU-05 Foto, voz y comprensión](CU-05_FOTO_VOZ_COMPRENSION.md): implementación local, decisiones, contratos y límites de validación. [Traspaso histórico](CU-05_CONTINUIDAD.md).
7. [CU-06 Recordatorios y preferencias](CU-06_RECORDATORIOS.md): Web Push, dispositivos, motor y límites; [publicación](evidence/cu-06/PUBLICACION.md) con despacho deshabilitado.
8. [CU-07 Entrega médica](CU-07_ENTREGA_MEDICA.md): plan efectivo, procedencia protegida, circuito probado, publicación y límites. [Traspaso histórico CU-08](CU-08_CONTINUIDAD.md).
9. [CU-08 Responsabilidades y relevos](CU-08_RESPONSABILIDADES_RELEVOS.md): integrantes, aceptación, vigencia, tramos históricos y coordinación publicada; [verificación Cloud](evidence/cu-08/PUBLICACION.md).
10. [CU-09 Bienestar privado](CU-09_BIENESTAR_PRIVADO.md): espacio por cuenta, check-ins/notas, calendario, correcciones/eliminación y aislamiento; implementación publicada. [Traspaso histórico](CU-09_CONTINUIDAD.md).
11. [Estado y continuidad del trabajo](ESTADO.md): qué está terminado, qué falta y qué ejecutar a continuación.

El HTML de la CEO, disponible en `el HTML de referencia de la CEO`, es la referencia de tono, mascota, tipografías, paleta y contenido del módulo de cuidado. Desde el 21/10/2026 la estructura de pantallas, la navegación y las interacciones siguen los mockups aprobados del rework ([ADR-028](../DECISIONS.md)). El PDF `/home/mat/Work/Bata_Gris_resumen.pdf` complementa el contexto de producto. Se utilizarán la aplicación, Supabase Auth, base de datos y despliegue de este repositorio. No se conectará el Supabase separado ni el Netlify del prototipo, ni se copiarán sus datos, secretos o código monolítico.

## Decisiones acordadas

| Tema | Decisión |
|---|---|
| Usuarios | Pacientes y cuidadores tienen cuentas propias. Una persona puede cumplir ambas funciones en distintos vínculos. |
| Entrada inicial | Invitación vinculada a una ficha de paciente existente en BataGris. Sin alta autónoma de pacientes desde el módulo. |
| Gestión de acceso | Solo administración habilita o revoca los vínculos inicialmente. |
| Carga familiar | Una indicación recibida del profesional puede organizarse después de que la persona revise su carga. |
| Procedencia | Carga familiar y confirmación profesional dentro de BataGris se distinguen explícitamente. |
| Prioridades | Primero continuidad del cuidado; después distribución de responsabilidades y bienestar privado. |
| Inclusión | Voz para cargar y escuchar, lenguaje sencillo y adaptación por país. |
| UI/UX del cuidado | **Desde el 21/10/2026: rework integral con mockups aprobados por vista** ([ADR-028](../DECISIONS.md), [plan](../ux/rework/README.md)). El HTML de la CEO sigue siendo la referencia de tono, mascota, tipografías y paleta, pero ya no se replica pantalla por pantalla: navegación, densidad, flujos y componentes se rediseñan. El contenido de ejemplo se conserva. Desde el lote L6 (22/10/2026, [evidencia](../ux/evidence/rework-L6-cuidado-sistema/README.md)) `components/care/proto.css` es fuente propia del repositorio y ya no se regenera con `build-proto-css.cjs`; sus colores derivan de los tokens `--care-*` de `app/globals.css` y el marco del portal (personas, destinos, «Más», salir y comprobación de acceso de CU-02) vive en `components/care/frame/`. Desde L7 ([evidencia](../ux/evidence/rework-L7-cuidado-inicio/README.md)) el inicio de cada persona es un hub «Hoy» y medicación, indicaciones, turnos, trámites, hábitos, avisos e integrantes tienen pantallas propias (`/cuidado/[persona]/<sección>`, `components/care/sections/`); el inicio propio no muestra puntaje (CU-09) y registrar una ocasión siempre pide confirmarla. Desde L8 ([evidencia](../ux/evidence/rework-L8-cuidado-resto/README.md)) el Diario es una lista por semana con el detalle de cada observación en su pantalla y el resumen para el médico en `/cuidado/[persona]/diario/resumen`; Bienestar tiene «Hoy» y «Mi perfil de bienestar» (`/cuidado/bienestar/perfil`) sobre un solo motor de CU-09 (`wellbeing-panel.tsx`), sin indicadores con puntaje; las notas privadas están en el Diario. Antecedente: del 19/10 al 21/10 la regla fue "igual al HTML de la CEO" ([auditoría](evidence/fidelidad-ui/INFORME.md), [implementación](evidence/fidelidad-ui/IMPLEMENTACION.md)). |
| Forma de entrega | Cada segmento tiene alcance, plan y verificación propios. No se implementan etapas futuras para completar una pantalla. |

## Secuencia de entregas

| Segmento | Alcance | Dependencias | Condición principal de terminación |
|---|---|---|---|
| CU-00 | Definición del módulo y su integración. | Contexto de producto y revisión de `voice.v1`. | Actores, límites y significado de los datos documentados. |
| CU-01 | Cuentas, invitaciones, vínculo y revocación. | CU-00. | Paciente y cuidador acceden únicamente a sus vínculos autorizados. |
| CU-02 | Indicaciones y tratamiento mediante carga manual revisada, pauta y fuente. | CU-01. | La carga conserva procedencia y puede corregirse sin modificar documentos médicos. |
| CU-03 | Ocasiones de cumplimiento y organización diaria. | CU-02. | Cada ocasión se distingue; falta de registro no se convierte en incumplimiento. |
| CU-04 | Novedades y resumen del período para el médico. | CU-03. | Resumen por paciente y fechas reales, con datos declarados separados de hallazgos médicos. |
| CU-05 | Foto, voz de entrada y salida, revisión y comprensión. | CU-04 como recorrido a completar. | Las acciones centrales se pueden realizar y revisar con asistencia hablada. |
| [CU-06: plan e implementación](CU-06_RECORDATORIOS.md) | Recordatorios efectivos y preferencias. | CU-03 y recorrido accesible de CU-05. | Avisos programados, cancelación al cambiar la pauta y fallos de entrega comprobados. |
| [CU-07: implementación publicada](CU-07_ENTREGA_MEDICA.md) | Publicación desde consulta confirmada hacia el cuidado. | CU-02 a CU-06 y `voice.v1`. | Se conserva profesional, fuente y revisión, sin sustituir silenciosamente registros pasados. |
| [CU-08: implementación publicada](CU-08_RESPONSABILIDADES_RELEVOS.md) | Responsabilidades, colaboración y relevos. | CU-01 a CU-07. | Dos integrantes coordinan acciones con autoría y sin duplicar el cumplimiento. |
| [CU-09: implementación local](CU-09_BIENESTAR_PRIVADO.md) | Bienestar personal de la cuenta, paciente o cuidador. | CU-01 y separación de información de CU-00. | Las notas y check-ins personales no son accesibles por pertenecer al círculo. |

La relación entre varias cuentas y un paciente se prepara en CU-01 para autorizar accesos. La distribución de tareas y la vista de otros integrantes corresponden a CU-08.

CU-01 a CU-04 permitirán verificar gradualmente la organización manual. No representan por sí solos el producto completo para personas que necesitan voz ni un sistema de notificaciones. Esa aceptación requiere CU-05 y CU-06. CU-07 completa la entrega explícita desde la revisión confirmada; CU-04 aporta el retorno de información del cuidado al ámbito médico autorizado.

## Contenido mínimo de cada plan

Cada plan fija recorrido, alcance y exclusiones, correspondencia con las pantallas e interacciones del HTML, cambios en datos e interfaces, permisos, estados vacíos, errores, concurrencia, pruebas y activación. La aceptación incluye comparación de UI/UX con el prototipo y explicación de las diferencias necesarias. Las migraciones son aditivas y la prueba local usa datos ficticios. Los despliegues y sus comprobaciones se registran por separado.

El plan CU-05 está implementado y su código publicado con los límites de aceptación documentados. CU-06 tiene [plan e implementación local](CU-06_RECORDATORIOS.md), [pruebas](evidence/cu-06/README.md) y [operación](evidence/cu-06/OPERACION.md); entrega real y dispositivos físicos pendientes. El [traspaso CU-06](CU-06_CONTINUIDAD.md) es histórico. CU-07 tiene [plan efectivo](CU-07_ENTREGA_MEDICA.md) y [evidencia local](evidence/cu-07/README.md); su [publicación y migraciones Cloud están verificadas](evidence/cu-07/PUBLICACION.md). CU-08 tiene [plan efectivo](CU-08_RESPONSABILIDADES_RELEVOS.md) e [implementación local comprobada](evidence/cu-08/README.md); [publicación y migraciones Cloud verificadas](evidence/cu-08/PUBLICACION.md). CU-09 tiene [plan efectivo](CU-09_BIENESTAR_PRIVADO.md), [implementación comprobada](evidence/cu-09/README.md) y [publicación verificada](evidence/cu-09/PUBLICACION.md), con [recorrido preparado en producción](evidence/cu-09/PRUEBA_PRODUCCION.md). Se cierra la implementación y publicación del programa CU-00–09; la aceptación externa de CU-05/CU-06 sigue pendiente y no se agrega otra etapa. La tabla anterior fija su orden y propósito, no constituye una autorización para ejecutarlos juntos ni una especificación técnica completa de esas etapas.

## Ampliaciones posteriores

Gastos y reintegros, comunidad abierta, recursos y actividades, asistencia humana, recorridos por enfermedad, planes comerciales y relación con la agenda institucional quedan fuera del primer programa. Su presencia en el HTML no les otorga la misma prioridad que al circuito central.

La agenda institucional actual mantiene su comportamiento. Registrar un pendiente de cuidado no reserva un turno. La futura vinculación de agendas necesitará su propio plan.
