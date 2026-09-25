// Keep the deployment seed synchronized with the single application catalog.
import fs from "node:fs"
import { load } from "./lib/load-ts.mjs"
const { SPECIALTIES } = load("lib/consultations/specialties.ts")
const path = "supabase/migrations/202609250001_metrics.sql"
const source = fs.readFileSync(path, "utf8")
const values = SPECIALTIES.map((s, i) => `('${s.replaceAll("'", "''")}',${i})`).join(",\n")
fs.writeFileSync(
  path,
  source.replace(
    /(insert into public.referral_specialties\(name,position\) values\n)[\s\S]+?;/,
    `$1${values};`,
  ),
)
