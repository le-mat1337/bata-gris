# CU-14 — Color por persona, inicio «lo urgente primero» y «Tu día de hoy»

Minuta UX del 29/10/2026 de la CEO, puntos 1 y 3 ([transcripción](origen/2026-10-29-minuta-ux.md), pantallas `01-inicio.png` y `02-hoy.png`). Primera tajada (C1) de la fase C del plan del 3/11 (marca → landing → minuta). Rama `cuidado/C1-inicio-hoy`, desde `main` / `065890b` (landing publicada). Probado en local y **publicado** el 4/11/2026 (merge `83854a0`; [publicación](evidence/cu-14/publicacion/README.md)). Decisión: [ADR-037](../DECISIONS.md). Diseño: [spec](../superpowers/specs/2026-11-03-cuidado-c1-inicio-hoy-design.md); plan: [plan](../superpowers/plans/2026-11-03-cuidado-c1-inicio-hoy.md).

## De dónde sale

| Pedido de la minuta | Resultado |
|---|---|
| «Cada uno tiene su color, siempre el mismo, en toda la app»: azul para el familiar (dos tonos con multicuidado), violeta para el cuidador | Violeta para la cuidadora y azules para la familia, en las fichas de personas, el menú, las filas del inicio y de «Hoy» y la banda de cada página. El nombre va siempre escrito. |
| Inicio: «primero lo que vence o está más cerca»; sin nada urgente, un mensaje tranquilizador | «Tu día de hoy», «Por vencer», «Turnos próximos», «Cómo estás vos», «Resúmenes para la consulta» y «Personas que cuidás», de todas las personas juntas. Sin nada urgente: «Todo tranquilo por ahora». |
| Check-in diario «Tu día de hoy» para tildar: medicación, turnos, lo que vence, trámites; lo no tildado pasa al día siguiente | `/cuidado/hoy` con cinco grupos y «N cosas para hoy · M hechas». Turnos y trámites pasan; la medicación no. |
| Notificación matinal, «¿Qué tengo hoy?» por voz, score en «Cómo estás vos» | Fuera de esta tajada: C2 (avisos y score) y C3 (voz). |

## Decisiones (delegadas por el usuario el 03/11/2026)

El usuario dijo «decidí vos todo y arrancá». Las llamadas, con su razón:

- **Colores que conviven.** La persona manda en la banda del encabezado; la sección conserva su color en íconos, bordes y menú. Así se cumplen la minuta y CU-11, que también pidió la CEO.
- **La medicación no pasa al día siguiente.** Una dosis de ayer no se toma hoy. Pasan los turnos sin confirmar (hasta 7 días) y los trámites vencidos.
- **«Por vencer» con los trámites que ya existen.** Una receta o una orden se carga como trámite con su fecha. No hay un tipo nuevo ni migración.
- **Ventana de 7 días** para lo que vence y los turnos, la propuesta de la minuta.
- **Barra del celular «Inicio · Hoy · Diario · Gastos · Más».** «Bienestar» pasa a «Más» y queda a un toque desde «Cómo estás vos». La maqueta muestra «Inicio · Hoy · Familia · Gastos · Yo», pero la minuta deja el orden al implementar, y «Familia» y «Yo» ya están en las fichas de arriba.
- **«Cómo estás vos» sin puntaje** hasta C2: es el check-in de bienestar de CU-09.
- **Una cuenta paciente de su propio círculo** conserva su inicio de CU-04 y aparece como «Vos» en «Tu día de hoy».

## Pantallas

- **Inicio de la cuidadora (`/cuidado`).** «Hola, Camila» con la fecha larga. Debajo, en orden:
  - «Tu día de hoy», con el conteo y «Ver tu día»;
  - «Por vencer», hasta cinco filas: «Renovar receta · Alex» y «en 3 días», con lo vencido primero;
  - «Turnos próximos», hasta cinco: «Cardiología · Alex» y «Vie 9:30»; los propios dicen «· Vos», y debajo está el enlace «Tus turnos»;
  - «Cómo estás vos», en violeta;
  - «Resúmenes para la consulta», un enlace por familiar;
  - «Personas que cuidás».

  Las tarjetas de la familia van en azul. Sin nada urgente, una tarjeta con la mascota: «Todo tranquilo por ahora».
- **«Tu día de hoy» (`/cuidado/hoy`).** Encabezado con «N cosas para hoy · M hechas». Debajo, en orden:
  - «Quedaron sin confirmar», con «Se realizó» y «No se realizó»;
  - «Medicación y hábitos», por persona, con la confirmación de CU-03;
  - «Turnos de hoy», con «Se realizó»;
  - «Vence pronto» y «Trámites pendientes», con «Marcar como hecho» y «Quitar la marca».

  Sin nada: la mascota y «Hoy no tenés nada para tildar.».
- **Navegación.** En el celular, «Hoy» en la barra y «Bienestar» primero en «Más». En escritorio, «Tu día de hoy» debajo del logo.
- **Color.** El chip «Yo» pasa a violeta y los familiares a azul. La banda de cada página toma el color de su persona.

## Qué cambia en datos y permisos

Nada en la base: sin migraciones ni APIs nuevas.
- **Lecturas.** El navegador pide, por cada círculo, los turnos, los trámites, el seguimiento y las indicaciones, con las mismas rutas y permisos de cada pantalla.
- **Escrituras.** Tildar un turno guarda `realizado`, y tildar un trámite agrega o quita la marca de hoy. Usan el mismo `POST` de ítems con la versión leída. Registrar una ocasión sigue siendo la declaración de CU-03.
- **Reglas.** Las reglas del día están en `lib/care/hoy.ts` y los tonos en `lib/care/personas.ts`.

## Límites

- Fechas del dispositivo, como el resto de los turnos y trámites: quien cuida en otra zona horaria ve «hoy» según su teléfono.
- Con tres personas, el inicio hace unos diez pedidos al abrirse. Alcanza para el piloto; si crece, una lectura agregada en el servidor.
- Los turnos propios del perfil se muestran pero no se tildan ni cuentan en «N cosas para hoy»: su forma no tiene «realizado».
- Si no se pudo consultar a una persona (turnos, trámites o medicación), el inicio y «Hoy» lo avisan y no dicen «Todo tranquilo» ni «nada para tildar».
- «Hoy» se recalcula al volver a la pantalla; mientras la pantalla está a la vista, el día no cambia solo a la medianoche.
- Desde el tercer familiar los azules se repiten (cuatro tonos) y los dos primeros se parecen entre sí: el nombre escrito es lo que distingue.
- Probado en Chromium con cuentas ficticias; falta un teléfono real.
