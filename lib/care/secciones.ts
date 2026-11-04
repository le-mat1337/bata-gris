// CU-11 (feedback de la CEO, 26/10/2026): «que resalten un poco más los colores entre páginas». Cada sección del
// cuidado tiene un color propio; las pantallas lo toman de variables CSS (`data-tono`, app/globals.css), así un
// cambio de color se hace acá y en esas variables. Los textos usan `ink` (AA sobre `soft` y sobre blanco).
// L9 (29/10/2026, ADR-033): los colores salen de la paleta «Bandada al amanecer» de la guía de marca. Violeta,
// lila, pervinca e índigo se parecen: cada sección lleva siempre su ícono y su nombre. El orquídea fuerte es un
// tono más oscuro que el de la paleta (#c685ce) para que la banda y los íconos se vean sobre blanco (3:1).
// C1 (3/11/2026, ADR-037): «azul» es el primer azul de la familia (lib/care/personas.ts), para «Tu día de hoy». La
// banda del encabezado pasa a llevar el color de la persona de la página; el de la sección queda en íconos y menú.

export const TONOS = {
  violeta: { ink: "#5a40ae", soft: "#ecebfa", strong: "#6a4fc0", line: "#cfc7f0" },
  cobalto: { ink: "#2f57b5", soft: "#e6edfb", strong: "#3a67cf", line: "#bfd0f3" },
  pervinca: { ink: "#4652b5", soft: "#e9ebfa", strong: "#626ed3", line: "#c6cbf1" },
  lila: { ink: "#6c4caa", soft: "#f1ecfa", strong: "#9575cf", line: "#d9ccf0" },
  indigo: { ink: "#504188", soft: "#eae7f4", strong: "#504188", line: "#c9c2e2" },
  orquidea: { ink: "#8c3d88", soft: "#fbeaf4", strong: "#b160ba", line: "#edc6e6" },
  ciruela: { ink: "#86386f", soft: "#f7e8f1", strong: "#964882", line: "#e5c2d7" },
  azul: { ink: "#3f5f8f", soft: "#e8eef6", strong: "#4a6c9e", line: "#c3d1e6" },
} as const
export type Tono = keyof typeof TONOS

export const SECCIONES = {
  inicio: "violeta",
  hoy: "azul",
  diario: "lila",
  gastos: "indigo",
  bienestar: "orquidea",
  paravos: "ciruela",
  red: "pervinca",
  perfil: "cobalto",
  agregar: "violeta",
  medicacion: "cobalto",
  turnos: "pervinca",
  tramites: "lila",
  habitos: "indigo",
  integrantes: "violeta",
} as const satisfies Record<string, Tono>
export type Seccion = keyof typeof SECCIONES

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PROPIAS: Record<string, Seccion> = {
  diario: "diario", gastos: "gastos", turnos: "turnos", bienestar: "bienestar", "para-vos": "paravos", red: "red",
  perfil: "perfil", bienvenida: "perfil", agregar: "agregar", avisos: "habitos", hoy: "hoy",
}
const DE_PERSONA: Record<string, Seccion> = {
  diario: "diario", gastos: "gastos", medicacion: "medicacion", indicaciones: "medicacion", turnos: "turnos",
  tramites: "tramites", habitos: "habitos", avisos: "habitos", integrantes: "integrantes",
}

/** Sección de una ruta del portal de cuidado. */
export function seccionDe(pathname: string): Seccion {
  const [, a, b] = pathname.split("/").filter(Boolean)
  if (!a) return "inicio"
  if (UUID.test(a)) return (b && DE_PERSONA[b]) || "inicio"
  return PROPIAS[a] ?? "inicio"
}
export const tonoDe = (pathname: string): Tono => SECCIONES[seccionDe(pathname)]
