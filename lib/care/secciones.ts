// CU-11 (feedback de la CEO, 26/10/2026): «que resalten un poco más los colores entre páginas». Cada sección del
// cuidado tiene un color propio; las pantallas lo toman de variables CSS (`data-tono`, app/globals.css), así un
// cambio de color se hace acá y en esas variables. Los textos usan `ink` (AA sobre `soft` y sobre blanco).

export const TONOS = {
  violeta: { ink: "#5446b5", soft: "#efedfb", strong: "#7b6fd4", line: "#d6d1f4" },
  ambar: { ink: "#85570d", soft: "#fbf1de", strong: "#c0841f", line: "#f0dbb2" },
  verde: { ink: "#2a7a4e", soft: "#e8f4ec", strong: "#3c9a62", line: "#c5e3cf" },
  rosa: { ink: "#a3355e", soft: "#f9ecf2", strong: "#c4537e", line: "#efcadb" },
  coral: { ink: "#a3441a", soft: "#fdeee6", strong: "#d9693a", line: "#f6d3c1" },
  turquesa: { ink: "#2b7575", soft: "#e5f2f2", strong: "#36908f", line: "#c2e0e0" },
  azul: { ink: "#3b4fae", soft: "#eaeefb", strong: "#6478dc", line: "#cdd5f4" },
} as const
export type Tono = keyof typeof TONOS

export const SECCIONES = {
  inicio: "violeta",
  diario: "ambar",
  gastos: "verde",
  bienestar: "rosa",
  paravos: "coral",
  red: "turquesa",
  perfil: "azul",
  agregar: "violeta",
  medicacion: "azul",
  turnos: "turquesa",
  tramites: "ambar",
  habitos: "verde",
  integrantes: "violeta",
} as const satisfies Record<string, Tono>
export type Seccion = keyof typeof SECCIONES

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PROPIAS: Record<string, Seccion> = {
  diario: "diario", gastos: "gastos", turnos: "turnos", bienestar: "bienestar", "para-vos": "paravos", red: "red",
  perfil: "perfil", bienvenida: "perfil", agregar: "agregar", avisos: "habitos",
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
