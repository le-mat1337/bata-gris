// Harness fuera de la aplicación: no registra rutas de demo ni evita auth en producción.
import fs from "node:fs"
import path from "node:path"
const root = process.cwd()
const target = "/tmp/batagris-home-preview"
fs.mkdirSync(path.join(target, "app"), { recursive: true })
if (!fs.existsSync(path.join(target, "node_modules")))
  fs.symlinkSync(
    path.join(root, "node_modules"),
    path.join(target, "node_modules"),
    "dir",
  )
const write = (name, text) => fs.writeFileSync(path.join(target, name), text)
write(
  "package.json",
  JSON.stringify({
    private: true,
    scripts: { dev: "next dev --webpack -p 3110" },
  }),
)
write(
  "tsconfig.json",
  JSON.stringify({
    compilerOptions: {
      target: "ES2020",
      lib: ["dom", "esnext"],
      jsx: "react-jsx",
      module: "esnext",
      moduleResolution: "bundler",
      esModuleInterop: true,
      resolveJsonModule: true,
      strict: true,
      skipLibCheck: true,
      paths: { "@/*": [root + "/*"] },
      plugins: [{ name: "next" }],
    },
    include: ["**/*.tsx", ".next/types/**/*.ts"],
  }),
)
write(
  "next.config.mjs",
  `export default { devIndicators: false, allowedDevOrigins: ['127.0.0.1'], experimental: { externalDir: true }, webpack(config) { config.resolve.alias['@']=${JSON.stringify(root)}; return config } }`,
)
fs.copyFileSync(
  path.join(root, "postcss.config.mjs"),
  path.join(target, "postcss.config.mjs"),
)
write(
  "tailwind.config.js",
  `module.exports = { ...require(${JSON.stringify(root + "/tailwind.config.ts")}).default, content: [${JSON.stringify(root + "/components/**/*.tsx")},${JSON.stringify(root + "/lib/**/*.ts")}] }`,
)
write(
  "app/layout.tsx",
  `import '@/app/globals.css'
export default function Layout({children}: {children: React.ReactNode}) { return <html lang="es"><body>{children}</body></html> }`,
)
write(
  "app/page.tsx",
  `import { AppShell } from '@/components/layout/app-shell'
import { HomeDashboard } from '@/components/home/home-dashboard'
import { WorkProtection } from '@/components/consultations/work-protection'
export default function Page() { return <WorkProtection><AppShell doctor={{name:'Profesional ficticio',license_number:'PRUEBA'}} isAdmin><HomeDashboard /></AppShell></WorkProtection> }`,
)
console.log("Harness preparado. Ejecutar: npm run dev --prefix " + target)
