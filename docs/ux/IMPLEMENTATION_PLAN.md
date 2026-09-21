# Plan incremental de implementación

Leer primero [PRODUCT_UX_SPEC.md](PRODUCT_UX_SPEC.md). Estado real en
[IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). Cada etapa produce un cambio revisable;
no mezclar todas en un PR ni ejecutar tareas futuras para completar enlaces de navegación.

## Secuencia

| Etapa | Depende de | Tipo | Resultado |
|---|---|---|---|
| UX-01 | Documentación | UI y composición de páginas | Base visual y recorrido representativo |
| UX-02 | UX-01 | UI y lógica de flujo | Continuidad de borradores y protección de trabajo |
| UX-03 | UX-02 | UI, cliente y endpoint de audio | Registro y resumen robustos |
| UX-04A | UX-03 | UI de revisión, contratos actuales | Validación navegable y cierre |
| UX-04B | UX-04A + decisión de retención | Backend, migración y UI | Revisión parcial recuperable |
| UX-05 | UX-04A | Pacientes, APIs, listas y UI | Búsqueda, selección y gestión explícita |
| UX-06 | UX-01 a UX-05; 04B resuelta o declarada diferida | Verificación transversal | Evidencia integral y correcciones |

UX-04B puede diferirse sin bloquear UX-05; no se puede declarar recuperación de revisión parcial
completa si se difiere. Prioridad de riesgo transversal: pérdida de trabajo y confusión de identidad.
Una regresión de estas áreas encontrada en UX-01 se corrige dentro del cambio, sin esperar otra etapa.

## UX-01 — Base visual y navegación

**Objetivo:** primer incremento visual navegable para comprobar dirección desktop/mobile.

- Tokens semánticos, tipografía, superficies, controles y estados comunes.
- Shell protegido, menú de cuenta y navegación adaptativa.
- Inicio con Nueva consulta, pendientes y recientes antes de indicadores.
- Separar Métricas reutilizando componentes/preferencias existentes. Si se agrega `/consultations`,
  reutilizar la lista vigente y declarar que búsqueda/paginación llegan en UX-05.
- Estructura visual de consulta y cabecera de paciente sin modificar estados/contratos.
- Mostrar solo destinos funcionales; Pacientes no aparece hasta UX-05.
- Ajustar el formulario a presentación progresiva preservando todos sus campos y su opcionalidad.

**Mapa inicial:** `app/(protected)/layout.tsx`, `app/(protected)/page.tsx`,
`app/(protected)/consultations/new/page.tsx`, `components/layout/`, `components/ui/`,
`components/consultations/patient-basic-form.tsx`, `components/dashboard/`, `app/globals.css`, `lib/brand.ts`.

**No incluye:** nuevas tablas, autosave, CRUD de pacientes, cambios de IA/audio, eliminación de guards.

**Aceptación:**

- [ ] Se identifica Nueva consulta sin desplazarse en las pantallas verificadas.
- [ ] Pendientes y recientes tienen prioridad sobre métricas y usan estados reales.
- [ ] Navegación, perfil, logout y rutas previas siguen funcionando; ningún enlace simulado.
- [ ] Formularios mantienen valores al expandir/contraer y no cambian requerimientos.
- [ ] Capturas de Inicio y Nueva consulta a 390 y 1440 px; comprobación a 320 px sin overflow global.
- [ ] Foco visible, etiquetas y contraste comprobados; controles utilizables con teclado.
- [ ] Lint/build ejecutados o bloqueo concreto documentado; no anunciar flujos clínicos probados si no se ejecutaron.

## UX-02 — Continuidad y prevención de pérdidas

- Reutilizar el flujo de captura con ID existente al abrir `draft`; nunca crear otro borrador al retomar.
- Resolver navegación al próximo paso tras confirmar resumen manteniendo análisis manual.
- Guardas por trabajo no guardado y grabación activa; reconocer límites de cierre móvil.
- Evitar que una respuesta tardía de resumen sobrescriba ediciones. Confirmación de reemplazo.
- Distinguir guardado en servidor de estado local. Reconciliar timeout/409 consultando estado real.
- Mantener identidad de paciente en todo el flujo; no cambiar asociación después de capturar.

**Mapa:** `new-consultation-flow.tsx`, `clinical-summary-review.tsx`, detalle de consulta,
`clinical-analysis-panel.tsx`, handlers de consulta/summary solo si hay necesidad comprobada.

**Aceptación:**

- [ ] Reabrir draft y continuar conserva ID y paciente; no incrementa consultas por reanudación.
- [ ] Datos temporales perdidos al recargar se explican honestamente y permiten reingreso.
- [ ] Editar durante generación de resumen no pierde cambios por respuesta tardía.
- [ ] Cancelar salida mantiene trabajo; confirmar salida libera micrófono.
- [ ] Navegar después de resumen no genera análisis automáticamente.
- [ ] Reintento tras respuesta incierta no repite una transición ya completada.
- [ ] Sin persistencia de audio/transcripción en storage navegador, DB, logs ni caché.

## UX-03 — Registro, audio y resumen

- Dos modalidades visibles, textos para médicos, consentimiento vigente sin bypass.
- MIME negociado de extremo a extremo, límites explícitos y mensajes por tipo de error.
- Máquina de estados de grabación que impida controles incompatibles y doble envío.
- Limpieza de tracks/timers y explicación de interrupciones.
- Revisión del resumen con transcripción secundaria, acciones explícitas y errores locales.

**Mapa:** `components/voice-recorder.tsx`, `lib/transcription.ts`,
`app/api/transcriptions/route.ts`, `new-consultation-flow.tsx`, `clinical-summary-review.tsx`.

**Aceptación:**

- [ ] Permiso aceptado/rechazado, sin dispositivo y formato incompatible tienen salidas útiles.
- [ ] Pausa/reanudación/detención coherentes; abandonar apaga captura.
- [ ] Formato elegido llega intacto al servidor; nombres/extensiones no fuerzan WebM.
- [ ] Error de transcripción permite reintentar con el audio aún en memoria sin falsa persistencia.
- [ ] Reemplazar audio requiere confirmación; escritura sigue disponible según guards actuales.
- [ ] Navegadores desktop y mobile realmente probados quedan registrados; emulación no equivale a dispositivo.

## UX-04A — Revisión médica y finalización

- Índice de nueve secciones, progreso visible, Siguiente pendiente y tarjetas contraíbles.
- Estados de decisión coherentes con validez de texto y motivos.
- Edición y comparación con original; previa de resultado final.
- Informe, descarga PDF, seguimiento y feedback opcional en orden de tarea.
- Etiquetar sugerencia de interconsulta como original IA; no confundir con decisión final.
- Presentar recuperación de formato incompatible sin prometer regeneración del original.

**Mapa:** `clinical-validation-panel.tsx`, `validation-section-card.tsx`,
`analysis-section-content.tsx`, `validated-output-view.tsx`, `clinical-follow-up-panel.tsx`,
`ai-feedback-panel.tsx` y detalle. Schema de validación como contrato, no como objeto de simplificación.

**Aceptación:**

- [ ] Nueve decisiones obligatorias; rechazo sin motivo y edición vacía impiden confirmar en UI y servidor.
- [ ] Contador y tarjeta coinciden; reabrir sección no borra decisión ni edición.
- [ ] Todas las decisiones se revisan también con teclado y en mobile.
- [ ] Confirmación exitosa muestra versión validada; error conserva revisión local.
- [ ] `ai_output` antes/después permanece igual y PDF contiene versión final autorizada.
- [ ] Guardar seguimiento no dice turno reservado ni mensaje enviado.
- [ ] No se afirma recuperación tras recarga mientras UX-04B no exista.

## UX-04B — Persistencia de revisión parcial (extensión separada)

[ADR-022](../DECISIONS.md#adr-022-revisión-parcial-recuperable-y-retención-acotada--ux-04b):
decisiones de producto aceptadas el 2026-09-18 e implementación/pruebas locales autorizadas.
Retención B: 7 días desde cambio efectivo guardado, máximo 30 días por ciclo. Autosave y guardado
manual, conflicto visible, descarte confirmado y eliminación atómica al descartar/validar.

D22-04 está comprobada en local; falta instalar y verificar la limpieza en cada destino remoto.
La decisión del 2026-09-21 acepta reaparición de revisiones tras restaurar y retira la protección
especial de restauración y aprobación de plazo residual como condiciones de activación. **La activación remota requiere sus propias comprobaciones**; la activación local ya se realizó.
Sin merge, push, despliegue ni datos reales. Ver [preparación y límites](evidence/ux-04b/README.md).

Implementación preparada y probada por capas; ver [matriz nueva](evidence/ux-04b/implementacion/README.md).
Entidad separada por consulta con decisiones parciales, versión,
fecha de actualización y referencia verificable al análisis; RLS por médico. No duplicar contenido
original si puede reconstruirse. Estado clínico sigue `ai_generated`. Sin service role clínico.
Actualización con versión esperada; conflicto entre pestañas visible. Limpieza/invalidation al validar
según ADR. Ningún autosave de audio, transcripción o resultado final firmado.

**Aceptación:**

- [x] Reglas de producto y retención primaria aprobadas en ADR-022.
- [x] D22-04 y migraciones verificadas para activación local; repetir en destino remoto.
- [x] Recarga recupera decisiones parciales propias y distingue revisión pendiente de resultado final.
- [x] Otro médico no puede leer/escribir el borrador ni deducir existencia.
- [x] Dos pestañas generan conflicto controlado; no sobrescritura silenciosa.
- [x] Datos obsoletos o asociados a otro análisis no se aplican.
- [x] Error de autosave visible, sin marcar Guardado; finalización no permite autosave posterior inválido.
- [x] Auditoría sin contenido y política de limpieza comprobada.

## UX-05 — Pacientes, historial y métricas

- Rutas de pacientes, búsqueda paginada y selección por ID autorizado.
- Alta breve y edición explícita; conservar opción sin identificar.
- Contrato discriminado para existente/nuevo/anónimo, sin `doctorId` del cliente.
- Evaluar duplicados actuales antes de constraints; no migración destructiva ni fusión automática.
- Historial por paciente y global; filtros/orden estables y payload mínimo.
- Separar errores de métricas de cero; período/denominador y preferencias intactos.

**Mapa:** nuevas rutas protegidas de pacientes/consultas, `app/api/consultations/route.ts`,
`lib/consultations/`, schemas, queries de dashboard y componentes de lista.

**Aceptación:**

- [ ] Selección no modifica ficha; edición ocurre en acción explícita.
- [ ] Homónimos distinguibles; coincidencia documental no fusiona silenciosamente registros.
- [ ] IDs ajenos, búsquedas y paginación conservan RLS y autorización.
- [ ] Búsqueda funciona más allá de la primera página; orden estable evita saltos/duplicados.
- [ ] Filtros se conservan al volver sin filtrar toda la DB en cliente.
- [ ] Búsquedas identificatorias no se registran en telemetría/logs.
- [ ] Error de agregación se muestra como error; métricas existentes/preferencias no se pierden.

## UX-06 — Verificación integral

Recorrer casos ficticios: consulta escrita, audio, paciente nuevo/existente/sin identificar,
aceptar/editar/rechazar secciones, retomar draft, resumen confirmado y análisis pendiente,
PDF y seguimiento. Probar errores 401/403/404/409/503 según contratos, desconexión,
respuesta tardía, doble clic y dos pestañas. No tests que solo repitan la implementación:
foco en transiciones, aislamiento, pérdida de trabajo y semántica clínica.

Matriz visual: 360/390, 768, 1280/1440; reflow 320; zoom y teclado; textos largos,
nombres homónimos, muchos resultados, vacío/error, teclado virtual y contenido clínico extenso.

Regresión: login/invitación/reset/perfil/logout, admin según rol, RLS entre dos médicos,
versiones legacy visibles y PDF sin transcripción. Mantener formato actual de estados.

Sesiones con médicos, cuando estén disponibles: iniciar consulta; identificar homónimo;
pausar audio; escribir; corregir resumen; rechazar con motivo; retomar; descargar informe.
Registrar éxito sin ayuda, errores, abandonos y duración, sin contenido clínico ni PII.
No afirmar validación con usuarios por haber completado pruebas automatizadas.

## Cierre de cada etapa

1. Revisar diff y ejecutar lint/build del repo; comprobaciones funcionales proporcionales al riesgo.
2. Documentar entorno, datos ficticios, comandos, resultados y bloqueos; capturas solo con datos ficticios.
3. Actualizar estado, README/documentos afectados y ADR si corresponde. No marcar casillas sin evidencia.
4. Commit acotado en español. No mezclar, desplegar ni resetear bases compartidas como parte del cierre.
5. Reportar resultado, limitaciones y siguiente etapa; una dependencia faltante no autoriza bypasses.
