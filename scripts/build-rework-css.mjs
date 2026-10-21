// Compila el CSS de las maquetas del rework: Tailwind del producto + tokens propuestos (docs/ux/rework).
import { execFileSync } from "node:child_process"
execFileSync("npx", ["tailwindcss", "-c", "docs/ux/rework/tailwind.rework.config.ts", "-i", "docs/ux/rework/mockups/_tokens.css", "-o", "docs/ux/rework/mockups/_rework.css", "--minify"], { stdio: "inherit" })
