import type { CarePatientSummary } from "@/lib/care/contracts"

// «Yo» del prototipo = la propia cuenta. Si la cuenta es paciente de un círculo, ese círculo es
// su «Yo»; los demás vínculos son «familiares» y toman color por orden, como famColor(i).
export type CarePerson = CarePatientSummary & { colorIndex: number | null; homonym: boolean }
export function carePeople(patients: CarePatientSummary[]) {
  const own = patients.find((p) => p.role === "patient") ?? null
  const others = patients.filter((p) => p !== own)
  const count = new Map<string, number>()
  for (const p of patients) count.set(p.name.trim().toLowerCase(), (count.get(p.name.trim().toLowerCase()) ?? 0) + 1)
  const mark = (p: CarePatientSummary, colorIndex: number | null): CarePerson => ({
    ...p,
    colorIndex,
    homonym: (count.get(p.name.trim().toLowerCase()) ?? 0) > 1,
  })
  return {
    yo: own ? mark(own, null) : null,
    familiares: others.map((p, i) => mark(p, i)),
  }
}
export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? ""
}
export function initial(name: string) {
  return name.trim().charAt(0).toUpperCase() || "?"
}
