# Ajustes del espacio de consulta

Continuación del rediseño en `feat/rediseno-flujo-consultas`.

## Interfaz implementada

- La ficha lateral comienza junto al encabezado y ocupa la altura disponible del viewport. Conserva el ancho aproximado del 29%, la identidad accesible y el scroll interior independiente. Desde 1024 px la ficha permanece al costado; por debajo de ese ancho mantiene el acceso desplegable a Paciente. Entre 1024 y 1279 px las comparaciones internas se apilan para mantener legibles los editores.
- «Nueva consulta» abre el selector sobre Inicio o Consultas. Cancelar conserva la URL, los filtros y el foco del botón de origen. La navegación ocurre después de confirmar la creación. El alta y la reconciliación de respuestas inciertas reutilizan el flujo existente.
- La evaluación muestra una sección activa dentro de los cuatro grupos. El selector indica pendientes, decisiones válidas y campos médicos por completar. «Siguiente pendiente» incluye el resultado médico y el seguimiento.
- Aceptar, Editar y Descartar están junto a la propuesta. Los textos de edición y motivos sobreviven a la navegación; cambiar de decisión exige confirmación cuando hay contenido. Aceptar no cambia de sección automáticamente.
- El editor médico muestra solamente los campos relacionados con la sección elegida. Diagnósticos médicos y diferenciales siguen separados; la codificación opcional es desplegable y conserva su búsqueda al navegar.
- Si no está habilitado el resultado estructurado, la propuesta ocupa el ancho disponible. Se eliminó la columna vacía con la explicación técnica. Las capacidades del entorno no se activan desde la interfaz.
- Alertas, datos faltantes y limitaciones tienen accesos permanentes. La recuperación y las notas opcionales quedan al final; la barra de acciones muestra el estado de guardado real.

## Contratos y persistencia

No hay migraciones ni cambios de endpoints, esquemas de firma, retención o permisos. Se conservan las nueve decisiones, la recuperación parcial, las versiones y la compatibilidad v1/v2. El nuevo cálculo de pendientes sirve para navegar; la validación completa del contrato sigue siendo la autoridad para finalizar.

Los componentes de cada sección permanecen montados aunque no estén visibles, para conservar también los buffers locales de edición y codificación. Esto no añade persistencia de datos temporales.

## Verificación

Comandos utilizados:

```sh
npm run lint
npx tsc --noEmit
npm run build
node scripts/check-evaluation-navigation.mjs
CONSULTATION_EVIDENCE_DIR=docs/ux/evidence/consultation-navigation node scripts/check-consultation-workspace-browser.mjs
git diff --check
```

La prueba de navegador usa Chromium y Supabase locales con datos ficticios, elimina sus registros al terminar y restaura las capacidades del entorno. Comprueba:

- Modal desde ambas páginas, devolución del foco y conservación de filtros.
- Paciente existente, nuevo y sin identificar; creación con respuesta perdida sin duplicados.
- Edición del paciente sin perder notas, resumen manual y propuestas concurrentes con reemplazo protegido.
- Selección de antecedentes, exclusiones, paginación y rechazo de versiones desactualizadas.
- Una sección visible por vez; edición, descarte y buffers conservados; diagnóstico explícito y progreso válido.
- Guardado y recuperación parcial, seguimiento, error y respuesta incierta de firma, cierre e informe/PDF.
- Revisión y firma reales tanto v1 como v2; vista sin editor estructurado a ancho completo.
- Pantallas de 320, 390, 768, 1024 y 1440 px según la vista; foco/Escape de modales y navegación por teclado.

Las respuestas de generación y transcripción están simuladas para probar las transiciones y fallos. No se validó el proveedor de IA, el reconocimiento de voz real ni el servicio externo de codificación. La autenticación, persistencia, comprobación de versiones, firma e informe/PDF usan las capas locales reales.

Resultados, capturas y registros: [evidencia de navegación](evidence/consultation-navigation/README.md).

Ajuste de 1024 px: [capturas y verificación del punto de cambio](evidence/consultation-1024/README.md).
