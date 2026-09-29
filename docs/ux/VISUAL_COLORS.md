# Color y jerarquía visual

Identidad vigente: **opción C, índigo y lavanda**, elegida por el usuario el 29/09/2026 después de comparar tres propuestas. Una identidad común conecta todo el producto; los colores adicionales comunican estados y datos. [Comparación original](evidence/color-directions/index.html) · [Verificación de la aplicación](evidence/indigo/README.md).

| Token o rol | Color | Uso |
| --- | --- | --- |
| `brand` | Índigo `#4F46E5` | Marca, acción principal, selección y foco |
| `brand-hover` | `#4338CA` | Hover y pulsación de acciones principales |
| `brand-ink` | `#3730A3` | Enlaces y texto sobre lavanda |
| `brand-soft` | `#EEF2FF` | Cabeceras claras y selección tenue |
| `brand-tint` | `#E0E7FF` | Hover secundario y acentos |
| `brand-border` | `#A5ADEE` | Bordes secundarios de marca |
| Fondo general | `#F7F7FB` | Lavanda casi blanca |
| Texto principal | `#1E293B` | Lectura de contenido |
| `success` | Verde `#15803D` | Confirmaciones y guardados finales |
| `warning` | Ámbar `#B45309` | Pendientes, presuntivos y advertencias |
| `danger` | Rojo `#B91C1C` | Errores y acciones destructivas |
| `neutral` | Gris `#475569` | Acciones secundarias y ausencia de datos |

## Reglas de presentación

- Inicio, Pacientes, Consultas, Métricas y Cuenta comparten la identidad índigo. La navegación inactiva es neutral; la selección usa lavanda tenue con texto oscuro.
- Las cabeceras son claras con títulos oscuros. Las tarjetas, fichas, modales y campos de lectura son blancos. Los encabezados clínicos usan fondos neutrales suaves e iconos índigo.
- Concentrar la intensidad en la acción principal. Las acciones secundarias usan contorno o fondo tenue; los iconos y contadores acompañan las etiquetas sin grandes paneles saturados.
- Los pendientes conservan etiquetas ámbar; las confirmaciones, verde; los errores y acciones destructivas, rojo. El color siempre acompaña texto e iconos.
- Las prioridades clínicas conservan rojo, naranja, amarillo, verde y azul, con gris cuando falta información. Conservar número, etiqueta y explicación. Los gráficos pueden distinguir categorías por color y mantienen sus rótulos.
- En el gráfico de triage de Métricas, cada etiqueta de urgencia va acompañada de un círculo del mismo color que su barra, sin escribir el nombre del color. Amarillo y naranja usan rellenos vivos con un borde interior oscuro para distinguir su contorno. Los recuentos y porcentajes permanecen visibles, también cuando valen cero.
- Guardar una consulta no convierte diagnósticos presuntivos en confirmados. Cada estado mantiene su etiqueta y su color.
- La cabecera de consulta muestra tres pasos conectados: Paciente, Registrar consulta y Revisar y finalizar. El actual usa círculo índigo y fondo lavanda; los completados, check verde; los pendientes, número gris. La leyenda anuncia el paso y la actividad real, incluida pausa y subida de audio. Solo la finalización confirmada completa los tres pasos; el autoguardado conserva la revisión activa y una corrección reabre el paso 3. [Evidencia del indicador](evidence/consultation-progress/README.md).
- La identidad y los datos del paciente forman una única ficha: avatar de iniciales, nombre y edad sobre lavanda; datos y acción de edición sobre blanco. En escritorio encabeza la columna lateral junto a los pasos, con antecedentes debajo. En móvil aparece entre los pasos y la grabación/revisión; la identidad permanece visible y los detalles comienzan contraídos. [Evidencia de la ficha unificada](evidence/unified-patient-card/README.md).
- El PDF usa encabezados índigo oscuro sobre blanco y cuerpo oscuro para impresión.

## Implementación

`app/globals.css` concentra los colores. `tailwind.config.ts` expone `brand`, `brand-ink`, `brand-soft`, `brand-tint`, `brand-border` y `brand-hover`, además de los tokens semánticos. Evitar colores de sección escritos directamente como clases `sky-*`, `violet-*` o `blue-*` en las pantallas activas.

Los roles tipados `home`, `patient`, `analysis` y `account` se mantienen como alias de `brand` para que los componentes compartan la identidad. Los roles de estado permanecen independientes. `Button`, `Badge` y `AlertDialogAction` conservan sus interfaces; `destructive` tiene precedencia sobre el tono.

```tsx
<Button tone="brand">Nueva consulta</Button>
<Button tone="analysis" variant="outline">Preparar con IA</Button>
<Button tone="success">Finalizar consulta</Button>
<Badge tone="warning">Pendiente</Badge>
```

Los botones neutros usan `outline`/`ghost` sin tono explícito. Pasar `tone` explícitamente cuando la acción pertenezca a un rol, incluidos los portales de diálogos.

Tema claro único. La galería A/B/C es un artefacto de exploración independiente, no un selector de temas del producto. Esta implementación no cambia APIs, persistencia, dependencias ni contratos clínicos.
