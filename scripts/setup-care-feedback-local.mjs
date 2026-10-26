// Crea fixtures ficticias nuevas de CU-10 en Supabase local y las guarda en /tmp/cu10-fixtures.json (0600).
import { createFixtures, FIXTURES } from "./lib/care-feedback-local.mjs"
const f = await createFixtures()
console.log(`Fixtures CU-10 en ${FIXTURES} (círculo ${f.circle}). Las contraseñas no se imprimen.`)
