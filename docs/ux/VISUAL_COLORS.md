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

## Sistema visual del rework (L0, 21/10/2026)

Aprobado por el usuario como mockup [00-fundamentos](rework/mockups/00-fundamentos.html) ([ADR-028](../DECISIONS.md)). La identidad índigo opción C no cambia; se agregan:

- **Tipografía.** Inter en el lado médico, cargada con `next/font` en `app/layout.tsx` (variable `--font-inter`, token `--font-sans`). Se eligió por sus dígitos tabulares: horas, documentos y signos vitales se alinean en columna. El portal de cuidado conservó DM Sans y Syne hasta L9 (ver más abajo). Escala nueva en `tailwind.config.ts`: `text-title` (30/36), `text-title-sm` (24/32), `text-section` (20/28), `text-block` y `text-body` (16/24), `text-body-sm` (14/20) y `text-meta` (12/16). Ningún dato esencial por debajo de 12 px.
- **Neutros con un rol cada uno.** `--surface`, `--surface-muted`, `--line`, `--line-strong`, `--field-border` (3,6:1, también `--input`), `--text`, `--text-muted`, `--text-subtle`. En Tailwind: `surface`, `line`, `ink`.
- **Prioridad orientativa como tokens.** `--priority-{1..5,none}` con `-on`, `-ink`, `-soft` y `-border`, una sola fuente para la consulta, el documento confirmado y Métricas. Los `-soft` coinciden con los fondos anteriores. Componentes: `PriorityBadge` (número + etiqueta) y `PrioritySelector` (seis opciones a la vista). El 2 usa `#C2410C` para que el número blanco cumpla AA.
- **Estados.** `StatusTag` (adjetivo + ícono, sin enlace). Estado de consulta: «Por terminar» y «Confirmada» en todo el producto. Diagnóstico: presuntivo índigo punteado, confirmado verde, descartado gris.
- **Contenedores, radios y sombras.** `max-w-page` (1440), `max-w-reading` (960), `max-w-workspace` (1800); `rounded-control` (10 px), `rounded-card` (14 px); `shadow-card`, `shadow-overlay`, `shadow-bar`.
- **Componentes base.** `Button` con tamaño compacto real (36 px solo desde 1024 px), `NativeSelect`, `Field` (ayuda y error asociados), `PageHeader`, `EmptyState`, `Skeleton`, cerrar de 44 px en diálogos y paneles, `Toaster` solo para éxitos y `confirmAction`/`ConfirmHost` en lugar de `window.confirm`.

Las vistas adoptan `PageHeader`, la escala y el resto de los componentes en sus propios lotes. El bloque `.dark` se eliminó: el producto mantiene tema claro único. Evidencia: [rework-L0-fundamentos](evidence/rework-L0-fundamentos/README.md).

## Portal de cuidado (L6, 22/10/2026)

> Fuentes, paleta y colores por persona reemplazados por L9 (29/10/2026); la estructura de tokens y clases sigue vigente.

Aprobado como mockup [14-cuidado-sistema](rework/mockups/14-cuidado-sistema.html). Conserva la mascota, DM Sans y Syne (archivos locales en `public/care/fonts`) y la paleta rosa y violeta, con texto AA:

- **Tokens.** `--care-bg`, `--care-bg2`, `--care-surface`, `--care-line`, `--care-line-strong`, `--care-ink`, `--care-muted`, `--care-subtle`; `--care-rose`/`-ink`/`-soft`, `--care-purple`/`-ink`/`-soft`, y `-ink`/`-soft` para verde, turquesa, ámbar y peligro. El degradado de los botones (`--care-grad`, `#A3355E → #5446B5`) deja el texto blanco a 6,4:1 en su extremo más claro (antes ≈ 4:1). En Tailwind: `care` (`bg-care-surface`, `text-care-muted`, `text-care-purple-ink`…).
- **Componentes.** Clases `cuidado-*` en `app/globals.css` (no `care-*`, que siguen siendo del CSS heredado hasta L7 y L8): `cuidado-title`, `cuidado-brand`, `cuidado-card`, `cuidado-btn`, `cuidado-btn-outline`, `cuidado-btn-ghost`, `cuidado-link`, `cuidado-field`, `cuidado-label`, `cuidado-hint`, `cuidado-chip`, `cuidado-tag`, `cuidado-skel` y `cuidado-dialog`. Objetivos de 44 px o más y foco violeta de 3 px.
- **Personas.** Cada persona cuidada conserva su color por orden (violeta, rosa, verde, azul, ámbar, turquesa), con la variante oscura para el texto; «Yo» es neutro.
- **Contenido heredado.** `components/care/proto.css` toma sus variables de estos tokens; los textos de color de las tarjetas (`--green-t`, `--blue-t`, `--teal-t`, ámbar) se oscurecieron hasta 4,5:1 sobre sus fondos teñidos. Se quitaron el agrandado de texto en escritorio (104 %, 112 % y 120 %) y el marco de teléfono: la escala de 16 px es la misma en todos los anchos.

## Colores por sección del portal de cuidado (CU-11, 26/10/2026)

> Tabla reemplazada por la de L9 (29/10/2026, ADR-033); la mecánica es la misma.

A pedido de la CEO («que resalten un poco más los colores entre páginas»), cada sección del cuidado tiene su color ([ADR-032](../DECISIONS.md)). La fuente es `lib/care/secciones.ts`; `app/globals.css` define las variables `--sec-ink`, `--sec-soft`, `--sec` y `--sec-line` por `data-tono`, y `npm run test:care:secciones` verifica que coincidan y que el texto cumpla AA.

| Tono | Texto (`ink`) | Fondo (`soft`) | Secciones |
| --- | --- | --- | --- |
| Violeta | `#5446b5` | `#efedfb` | Inicio, Sumar a otra persona, Integrantes |
| Ámbar | `#85570d` | `#fbf1de` | Diario y su resumen, Trámites |
| Verde | `#2a7a4e` | `#e8f4ec` | Gastos, Hábitos y avisos |
| Rosa | `#a3355e` | `#f9ecf2` | Bienestar y la escala |
| Coral | `#a3441a` | `#fdeee6` | Para vos |
| Turquesa | `#2b7575` | `#e5f2f2` | Red, Turnos y médicos |
| Azul | `#3b4fae` | `#eaeefb` | Mi perfil, Medicación, Indicaciones |

El color aparece en la banda del encabezado (`.cuidado-pagehead`), el borde superior de las tarjetas (`.cuidado-card-sec`), el ícono de los títulos (`.cuidado-icon-sec`), el menú (`.cuidado-nav-sec`) y los accesos de «Todo sobre». La acción principal conserva el degradado rosa-violeta de la marca, y los estados conservan sus colores. El lado médico no cambia.

## Identidad «Bandada al amanecer» en el portal de cuidado (L9, 29/10/2026)

Guía de marca de la CEO, aprobada como maquetas [23](rework/mockups/23-cuidado-marca-escritorio.html), [24](rework/mockups/24-cuidado-sumar-persona.html) y [25](rework/mockups/25-cuidado-identidad.html) ([ADR-033](../DECISIONS.md)).

- **Tipografía.** Se carga con `next/font` en `app/layout.tsx` (variables `--font-montserrat`, `--font-nunito-sans` y `--font-lora`, sin precarga).
  - Montserrat en títulos, cifras y etiquetas cortas: `cuidado-title`, `cuidado-brand`/`cuidado-etiqueta`, `cuidado-cifra`, y los `h2`/`h3` del portal en SemiBold.
  - Nunito Sans en el texto: base de 17 px en `.care-root` y lectura de 15 px como mínimo.
  - Lora itálica solo en «Cuidamos a quienes cuidan.» (`cuidado-frase`).
- **Paleta.** Las primitivas `--bandada-*` están en `app/globals.css`, y los `--care-*` apuntan a ellas:

| Token | Valor | Uso |
| --- | --- | --- |
| `--care-bg` | `#f5f4fb` Niebla | Fondo |
| `--care-bg2` | `#ecebfa` Lavanda claro | Fondos secundarios |
| `--care-line` | `#dcd9f2` Lila línea | Líneas y bordes de tarjetas |
| `--care-line-strong` | `#8e87bc` | Borde de campos y botones secundarios (3,3:1) |
| `--care-ink` | `#2a2148` Noche índigo | Títulos y texto (14,9:1) |
| `--care-muted` | `#4e4870` | Texto corrido (8,5:1) |
| `--care-subtle` | `#6f6a8c` | Notas y fuentes (5,1:1) |
| `--care-cobalt` / `-ink` | `#3a67cf` / `#2f57b5` | Enlaces, cifras y foco |
| `--care-purple` / `-ink` | `#6a4fc0` / `#5a40ae` | Etiquetas e íconos |
| `--care-rose` / `-ink` | `#964882` / `#86386f` | Ciruela: detalle puntual |
| `--care-grad` | `#3a67cf → #6a4fc0` | Acción principal (texto blanco 5,2:1) |

Verde, turquesa, ámbar y rojo (`--care-green-*`, `--care-teal-*`, `--care-amber-*`, `--care-danger-*`) quedan solo para estados.

- **Colores por sección.** `lib/care/secciones.ts` y `data-tono`; `npm run test:care:secciones` exige esta tabla, AA del texto y 3:1 del color fuerte.

| Tono | Texto (`ink`) | Fondo (`soft`) | Fuerte (`--sec`) | Secciones |
| --- | --- | --- | --- | --- |
| Violeta | `#5a40ae` | `#ecebfa` | `#6a4fc0` | Inicio, Sumar a otra persona, Integrantes |
| Cobalto | `#2f57b5` | `#e6edfb` | `#3a67cf` | Medicación, Indicaciones, Mi perfil |
| Pervinca | `#4652b5` | `#e9ebfa` | `#626ed3` | Turnos y médicos, Red |
| Lila | `#6c4caa` | `#f1ecfa` | `#9575cf` | Diario y su resumen, Trámites |
| Índigo | `#504188` | `#eae7f4` | `#504188` | Gastos, Hábitos y avisos |
| Orquídea | `#8c3d88` | `#fbeaf4` | `#b160ba` | Bienestar y la escala |
| Ciruela | `#86386f` | `#f7e8f1` | `#964882` | Para vos |

- **Íconos y personas.** Los íconos de sección van en el color fuerte, que se distingue más que la tinta. Las personas siguen la paleta por orden: violeta, ciruela, cobalto, pervinca, orquídea e índigo. «Yo» es neutro.
- **Menú y tira.** `cuidado-menu-label`, `cuidado-tabs` y `cuidado-tab` (L9). El panel de marca del primer ingreso usa `cuidado-marca` y `cuidado-cielo` (el degradé del cielo).
- **Lado médico.** No cambia en L9: Inter, índigo opción C y prioridad clínica.

## Logo de La Bata Gris (CU-13, 03/11/2026)

El logo de la CEO (figura lila entre dos «B» plateadas, sobre violeta noche) es la marca de los dos lados. Se genera desde el original con `npm run brand:icons` ([docs/marca](../marca/README.md)).

- **Baldosa.** Sobre fondos claros la figura va siempre dentro de una baldosa violeta noche `#1a0c2a` con el radio de los controles (`LogoTile` en `components/brand/logo.tsx`): 36 px en los encabezados, 44 px en el menú lateral del cuidado y en las tarjetas de instalación. Es decorativa (`alt` vacío) porque el nombre va escrito al lado.
- **Dónde va.** Encabezado médico, administración, ingreso, salida y privacidad (`BrandMark`); menú lateral y cabecera del celular del cuidado. Reemplaza al estetoscopio índigo de L0 y a la mascota de L9 en esos lugares.
- **La mascota sigue.** Es el personaje: portada de `/login/cuidado`, inicio vacío, bienvenida, `AccessHead` y diálogos del cuidado.
- **Paleta.** El violeta noche del logo entra solo como fondo del ícono. El producto conserva «Bandada al amanecer» en el cuidado y el índigo en el médico.
