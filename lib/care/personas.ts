// C1 (minuta UX del 29/10, ADR-037): cada persona tiene su color, siempre el mismo, en todo el portal. La cuidadora
// («vos») es violeta; la familia, azul. Los dos primeros azules son los de la minuta (#4A6C9E y #5980B8); con más
// familiares se repiten en orden, por eso el nombre va siempre escrito al lado del color. Misma forma que los tonos
// de sección (lib/care/secciones.ts): `ink` es el texto (AA sobre blanco y sobre `soft`), `strong` el punto y la banda.

export type TonoPersona = { ink: string; soft: string; strong: string; line: string }

export const TONO_VOS: TonoPersona = { ink: "#5a40ae", soft: "#ecebfa", strong: "#6a4fc0", line: "#cfc7f0" }

export const TONOS_FAMILIA: readonly TonoPersona[] = [
  { ink: "#3f5f8f", soft: "#e8eef6", strong: "#4a6c9e", line: "#c3d1e6" },
  { ink: "#3d659c", soft: "#e8f0fa", strong: "#5980b8", line: "#c4d5ec" },
  { ink: "#2c6585", soft: "#e5f1f6", strong: "#3b7ea1", line: "#bcd9e6" },
  { ink: "#4a5ca3", soft: "#ebeef9", strong: "#5b6fb8", line: "#c9d0ee" },
]

/** Tono de una persona: `null` es la cuidadora; los familiares toman color por su orden (`colorIndex`). */
export function tonoPersona(colorIndex: number | null): TonoPersona {
  if (colorIndex === null) return TONO_VOS
  const n = TONOS_FAMILIA.length
  return TONOS_FAMILIA[((colorIndex % n) + n) % n]
}
