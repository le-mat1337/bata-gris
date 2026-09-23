# Continuidad clínica y cierre de consultas

Plan autorizado el 2026-09-23. Base `main` `9ca5190cfd43afeab333726d779650e5093f36b1`. Rama `feat/continuidad-clinica`. [ADR-023](../DECISIONS.md#adr-023-continuidad-clínica-y-cierre-de-consultas-2026-09-23). Referencia visual: `references/index-2.html`, sin ejecutar sus integraciones.

| Incremento | Implementación | Verificación y límites |
|---|---|---|
| I0 | Entorno Supabase descartable 55421/55422, matriz y evidencia | Reproducción de seis combinaciones ficticias; la causa del incidente original no fue reproducida |
| I1 | Acción explícita tras resumen, foco, fallback principal, fuentes desplegables y lectura progresiva | Chromium en 320/390/768/1440; audio/transcripción efímeros |
| I2 | Resultado/parcial v2; nueve decisiones; diagnósticos médicos independientes; triage con origen; firma y proyección atómicas; lectura/PDF v1/v2; OMS server-side | Contratos TS/SQL, firma real local, fixtures OMS; catálogo real sin activar |
| I3 | Contexto seleccionado con confirmación vacía, fuentes autorizadas y versionadas, snapshot original/preparado, prompt v3, timeline/comparación, evolución declarada, episodios múltiples | PostgreSQL y navegador con fuentes ficticias; generación del proveedor simulada |
| I4 | Cierre versionado, previa y PDF seleccionado, citas IANA, tareas, cuidadores y revocación, outbox idempotente y eventos | SQL y navegador; correo normal no configurado, simulación server-side bajo sesión |
| I5 | Agregados propios, período y zona visibles, denominadores/faltantes, preferencias separadas y adopción explícita | Fixture de 503 consultas, historia previa, duplicados, anónimos, selección vacía persistida |

## Contratos y datos

Las revisiones v1 pendientes mantienen lectura y firma; su conversión a v2 es explícita. Las revisiones nuevas usan v2 cuando la capacidad está activa. Las nueve decisiones siguen siendo obligatorias. Aceptar diferenciales IA no incorpora diagnósticos médicos. Se conservan los estados informado, negado explícitamente y no informado. Indicaciones y medicación son texto escrito por el médico; no hay receta electrónica ni prescripción IA.

El resultado firmado es inmutable. La firma compara el parcial vigente, reconstruye los originales, comprueba triage/referencias/códigos y guarda resultado/proyecciones/eliminación del parcial en una transacción. Las fuentes v1 no se reinterpretan como diagnósticos estructurados.

El contexto se obtiene del mismo médico y paciente. El cliente envía referencias y versiones, nunca contenido histórico arbitrario. Cada snapshot conserva original y preparación; los identificadores de texto libre pueden ocultarse mediante sustituciones literales. La vista previa muestra las instrucciones y el texto clínico que irá al proveedor. `clinical-analysis.v3` mantiene modelo/proveedor y separa resumen actual, antecedentes confirmados e históricos inciertos. Su estructuración actual no se completa con datos históricos.

Las observaciones nuevas tienen ID propio y referencias nulas. Persistente/resuelto requieren referencia a una observación incluida en el contexto. La comparación presenta omisiones como **no reevaluado**. Los anónimos y las fichas distintas quedan aislados. Los episodios se vinculan explícitamente a cada consulta y admiten varios vínculos.

## Cierre y comunicaciones

El cierre no altera el estado clínico `validated` ni la firma. Cada modificación confirmada crea una nueva versión. El PDF profesional y el documento seleccionado para paciente/cuidador tienen previas distintas. Este último solo contiene las secciones elegidas.

Las citas registran fecha, hora opcional, zona IANA y estado. Una propuesta sin hora no reserva un instante. El cuidador requiere identidad, relación, contacto, autorización y alcance; puede revocarse. Las tareas tienen vencimiento y estado.

El outbox conserva contenido, versión, actor, destino y clave del proveedor. Sus estados distinguen pendiente, aceptado por proveedor, entregado, fallido e incierto. El reintento mantiene la clave; incertidumbre requiere reconciliación. La autorización del cuidador se vuelve a comprobar al procesar. Una corrección de destino exige motivo explícito y no cambia la ficha.

En ejecución normal **correo no configurado**: el endpoint y la base impiden encolar. La simulación exige `CLINICAL_MAIL_MODE=simulated`, Supabase localhost y activación explícita en la base descartable. No hay worker externo, credenciales de correo, webhooks ni envío real. Los comandos simulados se ejecutan con sesión y RLS.

## Terminología

Adaptador OMS CIE-11 **MMS 2026-01, español**, con verificación individual por código. [Contrato oficial](https://id.who.int/swagger/v2/swagger.json) y [documentación](https://icd.who.int/docs/icd-api/APIDoc-Version2/). No convierte CIE-10 ni verifica expresiones complejas. Sin catálogo: diagnóstico sin código o código manual no verificado; 404 del catálogo: inválido.

La firma consulta nuevamente el catálogo y exige coincidencia de código, versión, descripción y entidad. Las atestaciones SQL tienen vigencia breve y requieren un secreto server-only cuyo hash se provisiona por operador. Los clientes no pueden emitir atestaciones por sí mismos. Configuración en `.env.example`; ninguna credencial se incluye en el repositorio. La prueba real del catálogo sigue siendo condición para activar esa integración.

## Semántica poblacional

Consultas actualmente validadas por `created_at`, fecha de consulta disponible. Intervalo `[inicio, fin)` en `America/Argentina/Tucuman`, últimos 30 días por defecto. Pacientes únicos por ficha; anónimos separados. Primera/reconsulta consulta toda la historia accesible, ordenada por fecha e ID.

Una observación demográfica por paciente, última consulta del período. Edad desde fecha de nacimiento a esa consulta; edad legacy aislada desconocida. Género administrativo actual. Una clasificación final por consulta; históricos v1 sin clasificación final. Diagnósticos confirmados por defecto, provisionales aparte, descartados excluidos; conteo único por consulta y agrupación literal sin fusionar sinónimos/sistemas. Los códigos manuales no verificados o inválidos se presentan separados por sistema/versión/código y texto literal; no se mezclan con códigos verificados ni con texto sin código. Múltiples diagnósticos pueden superar 100%. Errores distintos de cero.

Las preferencias clínicas son independientes del analytics técnico. Se preserva la selección previa, incluso vacía; nuevos defaults solo sin preferencias. La adopción de todas las métricas nuevas es explícita.

## Migraciones y activación

Migraciones aditivas `202609230001`, `004` a `009`: resultado/proyecciones, agregados, contexto/permisos, cierre/outbox, contratos efectivos, verificación de firma, timeline/preferencias. No se editan migraciones históricas del checkout base. Los grants históricos necesarios quedan formalizados en `005`, sin bootstrap manual. Entidades clínicas con médico activo, RLS y pertenencia a paciente/consulta; respuestas privadas sin caché y auditoría sin contenido/destinatarios.

Instalar primero lectura y DB; habilitar después `clinical_result_activation` solo tras comprobar recuperación UX-04B y pruebas del entorno. La migración deja la capacidad y el simulador desactivados. No se publicaron cambios ni se aplicaron migraciones compartidas. Ver [evidencia reproducible](evidence/continuidad-clinica/README.md).

## Preview con base compartida — 23/09/2026

El usuario autorizó probar con su cuenta en la base que comparten Preview y
Production. La migración `202609230010` conserva el UPSERT de perfil del cliente
anterior sin permitir cambiar identidad/estado ni crear perfiles sin rol admin.
Añade `clinical_preview_doctors`, privada al operador, para habilitar resultados
v2 únicamente a los médicos seleccionados sin activar globalmente la capacidad.
La activación sigue exigiendo médico activo y UX-04B disponible.

Las ocho migraciones nuevas se aplicaron por MCP como un lote atómico, preservando
consultas y parciales mediante comparación interna y registrando las versiones
originales. El registro adicional automático del lote se retiró del historial
de migraciones para evitar deriva: se conservan los ocho registros de archivos
originales. Ver evidencia QA en `preview/rollout/`. No se modificó el despliegue
productivo. Correo no configurado; catálogo OMS real aún pendiente.
