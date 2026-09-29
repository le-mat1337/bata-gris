// Exploration only: never imported by the application.
export const directions = [
  { id: "actual", label: "Referencia actual", letter: "Actual", description: "La versión con colores por sección, para comparar.", primary: "#BE3F32", background: "#F4F5FA", soft: "#FFF3EF" },
  { id: "azul", label: "Azul + pizarra", letter: "A", description: "Nítida y profesional. El azul concentra la energía en las acciones.", primary: "#2563EB", hover: "#1D4ED8", ink: "#1E40AF", background: "#F5F7FB", soft: "#EFF6FF", tint: "#DBEAFE", border: "#93B4F5" },
  { id: "petroleo", label: "Petróleo + marfil", letter: "B", description: "Más cálida y serena. El petróleo aporta una identidad propia sobre marfil.", primary: "#0F766E", hover: "#115E59", ink: "#115E59", background: "#FAF9F6", soft: "#F0FDFA", tint: "#CCFBF1", border: "#73B9AE" },
  { id: "indigo", label: "Índigo + lavanda", letter: "C", description: "Más expresiva y digital. El índigo destaca sobre una base de lavanda tenue.", primary: "#4F46E5", hover: "#4338CA", ink: "#3730A3", background: "#F7F7FB", soft: "#EEF2FF", tint: "#E0E7FF", border: "#A5ADEE" },
]

function hsl(hex) {
  const rgb = hex.match(/[a-f\d]{2}/gi).map(v => parseInt(v, 16) / 255)
  const max = Math.max(...rgb), min = Math.min(...rgb), delta = max - min
  const light = (max + min) / 2
  const saturation = delta ? delta / (1 - Math.abs(2 * light - 1)) : 0
  const [r, g, b] = rgb
  const hue = !delta ? 0 : max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  return `${hue * 60} ${saturation * 100}% ${light * 100}%`
}

export function directionCSS(palette) {
  if (palette.id === "actual") return ""
  const roles = ["brand", "home", "patient", "analysis", "account"]
  return `
    :root {
      --background: ${hsl(palette.background)};
      --foreground: ${hsl("#1E293B")};
      --primary: ${hsl(palette.primary)};
      --secondary: ${hsl(palette.soft)};
      --secondary-foreground: ${hsl(palette.ink)};
      --accent: ${hsl(palette.soft)};
      --accent-foreground: ${hsl(palette.ink)};
      --ring: ${hsl(palette.primary)};
      --border: ${hsl("#E2E8F0")};
      --muted: ${hsl("#F1F5F9")};
      --muted-foreground: ${hsl("#526077")};
      --preview-hover: ${palette.hover};
      ${roles.map(role => `--${role}: ${palette.primary}; --${role}-ink: ${palette.ink}; --${role}-soft: ${palette.soft}; --${role}-tint: ${palette.tint}; --${role}-border: ${palette.border};`).join("\n")}
    }
    .page-banner, .page-banner.tone-home {
      background: var(--brand-soft); color: hsl(var(--foreground));
      box-shadow: inset 0 0 0 1px var(--brand-tint);
    }
    .banner-description { color: hsl(var(--muted-foreground)); }
    .page-banner .ui-button { outline: none; }
    .page-banner .ui-button:focus-visible { outline: 2px solid var(--brand); outline-offset: 4px; }
    .page-banner .button-ghost, .page-banner .button-link { color: var(--brand-ink); }
    .page-banner .button-ghost:hover, .page-banner .button-link:hover { background: var(--brand-tint); }
    .app-navigation { color: hsl(var(--muted-foreground)); }
    .app-navigation:hover { color: var(--brand-ink); background: var(--brand-soft); }
    .app-navigation[aria-current="page"] { color: var(--brand-ink); background: var(--brand-soft); box-shadow: none; }
    .button-ghost.tone-account { color: hsl(var(--muted-foreground)); }
    .brand-symbol { background: var(--brand); box-shadow: none; }
    .block-heading { background: transparent; border-left-color: transparent; color: hsl(var(--foreground)); }
    .tone-icon { background: var(--tone-soft); color: var(--tone-ink); box-shadow: none; }
    .block-heading[data-tone="warning"] svg.tone-icon { background: #F1F5F9; color: #526077; }
    .patient-avatar { background: var(--brand-soft); color: var(--brand-ink); box-shadow: none; }
    .button-solid { box-shadow: 0 2px 3px #1E293B12; }
    ${roles.map(role => `.button-solid.tone-${role}:hover, .button-solid.tone-${role}:active`).join(",")} { background: var(--preview-hover); }
    .button-soft { background: var(--tone-soft); box-shadow: inset 0 0 0 1px var(--tone-border); }
    .voice-header { background: white; border-color: hsl(var(--border)); }
    .voice-header [aria-current="step"] { background: var(--brand-soft); color: var(--brand-ink); box-shadow: none; }
    .voice-panel { background: white; border-color: hsl(var(--border)); }
    .voice-panel h2 { color: hsl(var(--foreground)); }
    .voice-panel article.border-indigo-500 { background: var(--brand-soft); border-color: var(--brand); }
    .voice-flow .voice-section-colored { background: white; border-color: hsl(var(--border)); }
    .voice-flow .voice-section-colored > .voice-section-title { background: #F8FAFC; color: hsl(var(--foreground)); }
    .voice-flow .voice-section-colored > .voice-section-title svg { color: var(--brand-ink); }
    .voice-flow [aria-label="Diagnósticos"] article { border-color: hsl(var(--border)); }
    .voice-finalize-bar { border-top-color: hsl(var(--border)); }
  `
}
