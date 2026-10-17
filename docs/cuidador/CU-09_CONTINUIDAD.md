# Traspaso a CU-09 · bienestar personal

17/10/2026. **CU-09 no está implementado.** CU-08 está implementado, probado localmente y publicado por autorización posterior: lector compatible `ef08970`, implementación `928c4d8`, cinco migraciones `202610170008`–`012` aplicadas y verificadas en Cloud. Vercel READY y 66 controles públicos aprobados. [Publicación CU-08](evidence/cu-08/PUBLICACION.md). El commit documental posterior cierra el traspaso; revalidar HEAD sin asumir que coincide con el commit de implementación. Esta sesión preparó CU-09, sin ejecutarlo. CU-07 sí quedó publicado históricamente (`25ec991`, `0f54469`, cierre `5daee97`); revalidar rama/HEAD/estado al retomar, sin volver a esos commits.

## Base que debe conservarse

CU-01: cuentas y vínculos exactos por círculo, solo administración habilita/revoca; no permisos por parentesco o rol médico. CU-02/CU-07: revisiones inmutables, original profesional protegido y notas familiares separadas. CU-03: organización exacta, motor SQL, ocasiones y resultados compartidos con autor real. CU-04: novedades compartidas y snapshots v1/v2, revisión/guardado/publicación dirigidos separados. CU-05/CU-06: asistencia/avisos personales y aceptación externa pendiente, proveedores apagados.

CU-08: responsabilidad de coordinación por organización durante hasta 31 días, aceptación propia, propuestas de 48 horas, relevo atómico desde aceptación y renuncia explícita sin reemplazo. Una propuesta no concede acceso ni demuestra lectura/cumplimiento. Un responsable no tiene privilegios administrativos ni exclusividad sobre declaraciones. «Se ocupa» y «Registró» son distintos. Nueva membresía no hereda compromisos; bajas/cierres/fuente terminan vigencia conservando historia. Tramos se muestran junto a ocasiones, sin inventar hora para un día. No se agregó coordinación automática a resúmenes ni avisos. [Plan](CU-08_RESPONSABILIDADES_RELEVOS.md), [contratos](evidence/cu-08/CONTRATOS.md), [operación](evidence/cu-08/OPERACION.md), [pruebas](evidence/cu-08/README.md).

## Decisiones propias antes de CU-09

Escribir su plan efectivo antes de implementar. El bienestar pertenece a la cuenta del autor, **no al círculo ni al paciente**. No reutilizar Novedades, historia de coordinación o proyecciones administrativas como almacenamiento de notas privadas. Pertenecer al círculo o ser responsable no debe permitir leerlas. No incluirlas automáticamente en resumen médico, prompts, notificaciones o indicadores de desempeño.

Definir: contenido mínimo de check-in/notas, visibilidad, corrección/retirada/retención, relación opcional con contexto sin convertirla en permiso, efectos de perder todos los vínculos o deshabilitar cuenta, recibos y recuperación, lectura hablada privada explícita y tratamiento de cambio de cuenta/dispositivo. No inferir salud mental, diagnóstico o riesgo ni prometer asistencia humana. No convertir bienestar en evaluación familiar ni agregar mensajería/escalamiento sin alcance propio.

Leer fuentes originales completas pertinentes, especialmente pantallas de bienestar y redefiniciones finales. HTML `el HTML de referencia de la CEO`, PDF `/home/mat/Work/Bata_Gris_resumen.pdf`. Recorrer aislado con datos ficticios y red/servicios bloqueados; no copiar localStorage ni la promesa de privacidad del prototipo sin controles reales.

## Revalidación técnica

Leer README, CLAUDE, AGENTS aplicables, ESTADO, CU-00 y planes efectivos CU-01–08, evidencia/contratos/publicación CU-07 y CU-08, y pendientes CU-05/CU-06. Los traspasos anteriores son históricos. Inspeccionar wrappers finales, especialmente `care_coordination_state`, `care_coordination_read`, `care_follow_read`, `care_delivery_closure`, `care_coordination_closure` y los triggers de pérdida de acceso. No implementar contra la primera versión renombrada.

Revisar privacidad en UI → API → RPC → tablas/políticas. `lib/care/coordination.ts`, `components/care/coordination-panel.tsx`, `follow-up-panel.tsx`, portal, sesión, `use-care-io`, proveedor/lector/coordinador de audio. Nada privado en almacenamiento del navegador. Sondeo de permiso conserva edición/foco; incertidumbre oculta/bloquea y cambio de contexto descarta respuestas tardías.

Entorno local: app 3125, API 55321, DB 55322, `scripts/serve-care-local.mjs`. No build concurrente con servidor usado por tests; reiniciar si una interrupción terminó procesos. Fixtures de demo CU-08 en `/tmp/cu08-browser-fixtures.json`, privadas; suites de carreras revocan sus propias cuentas. Crear fixtures nuevas para nuevas pruebas y evidencia CU-09 separada. No resetear, sobrescribir evidencia CU-01–08 ni imprimir credenciales.

## Publicación y pendientes separados

CU-08 ya fue publicado por autorización explícita. Se respetó el orden: lector de ocasión compatible con campo opcional `coordination` antes de migración 011; migraciones nuevas y luego UI/API. Cloud y local coinciden en 14 funciones, tres tablas protegidas, 15 restricciones, seis triggers y un contrato; 100 tablas anteriores conservaron huellas y los permisos ajenos no cambiaron. No quedan migraciones pendientes en el cierre registrado. No hay contrato de resumen v3, conservar v1/v2. Recuperación aditiva, sin borrar historia. Esta autorización de publicación CU-08 no se extiende a publicar CU-09 ni a activar capacidades externas.

CU-05: proveedor remoto apagado; foto/voz/dispositivos externos pendientes, cinco llamadas pagas agotadas. CU-06: despacho apagado, recepción física pendiente. Las carreras de autorización push usan configuración transaccional revertida y ninguna llamada de transporte. CU-09 no resolverá estos pendientes por implicación ni habilitará servicios.

Pedido para una próxima sesión, sujeto a autorización explícita: analizar, escribir el plan y ejecutar exclusivamente CU-09, bienestar privado, con aislamiento efectivo frente a integrantes/admin/médicos, fixtures locales y evidencia propia; conservar las garantías anteriores. Sin Cloud, publicación, reset, cuentas reales, comunicaciones ni APIs pagas salvo autorización específica nueva.

## Aceptación que deberá acreditar CU-09

- Dos cuentas con acceso al mismo paciente: A registra su check-in/nota; B no puede leerlos, modificarlos, contarlos ni recuperarlos por identificador. Administración, secretaría y rol profesional tampoco. Una cuenta con varios roles conserva la separación entre permisos.
- Recarga y otra sesión del mismo autor conservan sus datos y autoría. Cambio de cuenta/logout elimina borradores y respuestas tardías; permiso incierto bloquea contenido. Definir expresamente qué ocurre al cambiar de paciente, porque el bienestar pertenece a la cuenta.
- Corrección/retirada según el modelo documentado; respuesta perdida, doble confirmación y conflictos no duplican registros. Transacciones realmente bloqueadas para las carreras de edición/baja pertinentes. No confundir ocultación en UI con aislamiento de API/RPC/tablas.
- Revocación del vínculo, pérdida del último círculo, cuenta deshabilitada y rehabilitación: efectos explícitos en acceso, conservación y recuperación. La nueva membresía no recibe datos de otra cuenta ni transforma bienestar en dato del paciente.
- Novedades, coordinación, resúmenes guardados/publicados v1/v2, lector médico, prompts y avisos no reciben datos privados ni señales de su existencia. Los indicadores globales del cuidado no cambian por registrar bienestar.
- HTML aislado y comparación 320/390/1440; teclado, foco, Escape, nombres accesibles, textos largos y escucha explícita cancelable. Sin promesa de voz física ni asistencia humana no verificadas.

Ejecutar lint/build, contratos y SQL, más regresiones pertinentes CU-01–08 y `voice.v1`; inspeccionar antes los scripts y usar fixtures nuevas. Guardar evidencia propia en `docs/cuidador/evidence/cu-09/`. Si se reutiliza `check-care-public.mjs`, fijar `CARE_PUBLIC_OUTPUT` a CU-09 y usar el destino local durante implementación. No ejecutar `--cloud` por inferencia ni reutilizar el instalador CU-08 para migraciones nuevas.

## Pedido autocontenido para la próxima sesión

> Trabajá en `/home/mat/Work/bata-gris`. Implementá exclusivamente CU-09: check-in y notas privadas de bienestar de quien cuida. Leé `docs/cuidador/CU-09_CONTINUIDAD.md`, revalidá git/HEAD/instrucciones y el cierre/publicación CU-08. No repitas etapas cerradas ni vuelvas a commits históricos. Antes de escribir implementación, resolvé alcance, permisos, datos/retención, revocaciones, recuperación, UX y pruebas en `docs/cuidador/CU-09_BIENESTAR_PRIVADO.md`; después ejecutá ese plan y probalo localmente en la misma sesión. La privacidad pertenece a la cuenta, no al círculo, y debe verificarse en UI → API → RPC → tablas/políticas. Conservá CU-01–08 y `voice.v1`, usá el HTML original como referencia aislada y documentá adaptaciones. Esta futura solicitud autoriza análisis, plan, implementación y pruebas locales; no requiere confirmar decisiones rutinarias. Consultá solo contradicciones materiales que no puedan resolverse con las decisiones documentadas, mientras avanzás con trabajo independiente. No incluye Cloud, publicación, reset, cuentas reales, comunicaciones, APIs pagas ni activación de proveedores. Dejá evidencia propia, estado actualizado y los pendientes externos anteriores separados.
