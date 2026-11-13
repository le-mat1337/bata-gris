import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".claude/**", ".next/**", "out/**", "build/**", "next-env.d.ts", "graphify-out/**", "public/voice-capture.js", "supabase/functions/**"]),
  {
    // Deuda heredada del prototipo v0. Estas reglas quedan en "warn" porque el
    // código que las viola (componentes legacy, page.tsx) se reemplaza en
    // Fases 2-4 (ver docs/NEXT_SESSIONS_PLAN.md). Re-elevar a "error" a
    // medida que se migre cada pieza. Acotado a los archivos donde Next carga
    // los plugins: un .cjs (herramientas de evidencia) no tiene react-hooks.
    files: ["**/*.{js,jsx,mjs,ts,tsx}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react/no-unescaped-entities": "off",
    },
  },
  // CommonJS tools load modules with require() by design.
  { files: ["**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
])

export default eslintConfig
