# CU-13 — Logo nuevo y plataforma instalable

Pedidos del 30/10/2026 (logo de la CEO) y del 3/11/2026 (PWA, pedido del usuario). Se implementó sobre `main` / `c9bd767`, en la rama `marca/A-logo-pwa`, como la fase A del plan del 3/11 (marca → landing → minuta del 29/10). Está probado en local y **publicado** el 3/11/2026 (merge `1a2745d`; [publicación](evidence/cu-13/publicacion/README.md)). Decisión: [ADR-035](../DECISIONS.md). Diseño: [spec](../superpowers/specs/2026-11-03-marca-pwa-design.md); plan: [plan](../superpowers/plans/2026-11-03-marca-pwa.md).

## De dónde sale

La CEO mandó el logo por WhatsApp (ahora en [docs/marca/origen](../marca/origen/logo-2026-10-30.jpg)) y el brief de la web, que pide el logo en la barra y en el favicon. El usuario pidió poder instalar la plataforma.

| Pedido | Resultado |
|---|---|
| Logo nuevo, «no reemplaza al fantasma» | El logo es el favicon, el ícono al instalar, el de las notificaciones y la imagen al compartir el enlace. Reemplaza al estetoscopio del médico y a la mascota del encabezado del cuidado. La mascota sigue en la portada del cuidado, el inicio vacío, la bienvenida y los diálogos. |
| «Que se pueda descargar una PWA» | El médico pasa a ser instalable (manifest propio). Los dos lados ofrecen «Instalar»: el diálogo del navegador en Android y escritorio, y los pasos de Safari en iPhone y iPad. |
| Brief web: favicon con la figura del logo, imagen para compartir con el logo sobre violeta noche | `app/icon.png`, `app/favicon.ico` y `app/opengraph-image.jpg` (1200×630, en JPEG para que WhatsApp la muestre). El logo de la portada y la mascota en WebP quedan listos para la landing. |

## Decisiones del usuario (03/11/2026)

- La landing va dentro de la app, en `/`, en una fase aparte (B). Esta ronda no la toca.
- Orden: primero el logo y la instalación, después la landing y al final la minuta del 29/10.
- Cuidado y médico instalables, con la figura del logo como ícono y un «Instalar» con pasos para iPhone.
- Implementación directa, sin maquetas previas: el logo y el brief son la referencia.

## Pantallas

- **Encabezados.** El logo en su baldosa violeta noche (`components/brand/logo.tsx`) va en el encabezado médico, administración, ingreso, salida y privacidad (vía `BrandMark`), y en el menú lateral y la cabecera del celular del cuidado.
- **«Instalar BataGris», lado médico.** En el menú de cuenta (escritorio) y en la hoja «Más» (celular), antes de «Salir», también en «Mi perfil». En iPhone y iPad muestra los pasos de Safari, sin la promesa de avisos: el lado médico no tiene notificaciones.
- **«Llevala en tu celular», cuidado.** Tarjeta en «Mi perfil» con «Instalar Bata Gris». En iPhone y iPad abre «Instalar Bata Gris en tu iPhone o iPad» con tres pasos: Compartir, «Agregar a inicio», «Agregar».
- **Inicio del cuidado.** Cuando el navegador ya ofrece instalar con un toque, una tarjeta corta al pie: «Instalá Bata Gris en este dispositivo».
- **Avisos en iPhone.** El mensaje que pide agregar la plataforma a inicio suma «Los pasos están en Mi perfil.».

## Qué cambia en datos y permisos

Nada en la base: sin migraciones ni cambios de API. El proxy deja público `/medico.webmanifest` (el navegador pide el manifest sin cookies). La instalación no guarda nada en el navegador.

## Límites

- Probado solo en Chromium de escritorio con el evento del navegador simulado y agentes de usuario de iPhone, iPad y Android. Falta la prueba en teléfonos reales: un Android con la PWA de cuidado ya instalada (cambia el ícono, no aparece una segunda app), un iPhone agregando cada lado a inicio y la vista previa del enlace en WhatsApp.
- iOS no actualiza el ícono de una app ya agregada: hay que volver a agregarla.
- Chrome anterior a la versión 117 no ofrece instalar, porque el service worker no tiene `fetch` (C-12).
- Si se rechaza el diálogo nativo, «Instalar» no vuelve hasta la próxima carga: el navegador da el evento una sola vez.
- El alcance del médico (`/`) contiene al del cuidado (`/cuidado`): al abrir un enlace, el navegador elige el más específico.
- Los íconos salen del JPEG de WhatsApp. Los PNG transparentes que pide el brief web siguen pendientes; con ellos se regenera todo con `npm run brand:icons`.
- Los textos que dicen «app» y los dos nombres visibles («BataGris» y «Bata Gris») quedan como estaban, a decidir por la CEO.

Evidencia: [cu-13](evidence/cu-13/README.md).
