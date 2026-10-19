import type { CSSProperties } from "react"

// Convierte un atributo style del prototipo ("a:b;c:d") en un objeto de React, para copiar
// los estilos inline de cuidador.html sin reescribir sus valores a mano.
const cache = new Map<string, CSSProperties>()
export function css(text: string): CSSProperties {
  const hit = cache.get(text)
  if (hit) return hit
  const out: Record<string, string> = {}
  let depth = 0,
    start = 0
  const parts: string[] = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === "(") depth++
    else if (c === ")") depth--
    else if (c === ";" && depth === 0) {
      parts.push(text.slice(start, i))
      start = i + 1
    }
  }
  parts.push(text.slice(start))
  for (const part of parts) {
    const at = part.indexOf(":")
    if (at < 0) continue
    const prop = part.slice(0, at).trim()
    const value = part.slice(at + 1).trim()
    if (!prop) continue
    const key = prop.startsWith("--")
      ? prop
      : prop.replace(/^-webkit-/, "Webkit-").replace(/-([a-z])/g, (_, l: string) => l.toUpperCase())
    out[key] = value
  }
  cache.set(text, out as CSSProperties)
  return out as CSSProperties
}

// Paleta FAM_COLORES de cuidador.html (8099–8106). «Yo» siempre neutro.
export const FAM_COLORES = [
  { ico: "💜", bg: "rgba(123,111,212,.16)", border: "rgba(123,111,212,.45)", bottom: "#7B6FD4" },
  { ico: "🩷", bg: "rgba(196,83,126,.16)", border: "rgba(196,83,126,.45)", bottom: "#C4537E" },
  { ico: "💚", bg: "rgba(60,160,100,.16)", border: "rgba(60,160,100,.45)", bottom: "#3CA064" },
  { ico: "💙", bg: "rgba(100,120,220,.16)", border: "rgba(100,120,220,.45)", bottom: "#6478DC" },
  { ico: "🧡", bg: "rgba(184,131,42,.16)", border: "rgba(184,131,42,.45)", bottom: "#B8832A" },
  { ico: "🩵", bg: "rgba(60,160,160,.16)", border: "rgba(60,160,160,.45)", bottom: "#3CA0A0" },
] as const
export const famColor = (i: number) => FAM_COLORES[((i % FAM_COLORES.length) + FAM_COLORES.length) % FAM_COLORES.length]

// familiarAplicarTema (8114): acento y baño de la pantalla según la persona activa.
export function famTheme(index: number | null): CSSProperties {
  if (index === null)
    return { "--fam-accent": "rgba(20,15,35,.55)", "--fam-accent-strong": "rgba(20,15,35,.55)", "--fam-wash": "rgba(20,15,35,.05)" } as CSSProperties
  const c = famColor(index)
  return { "--fam-accent": c.bottom, "--fam-accent-strong": c.bottom, "--fam-wash": c.bg } as CSSProperties
}
