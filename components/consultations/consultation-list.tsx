"use client"
import { RegistryList } from "@/components/patients/registry-list"
export function ConsultationList({ mode = "all" }: { mode?: "all" | "home" }) {
  if (mode === "home")
    return (
      <div className="space-y-6">
        <section>
          <h2 className="mb-3 text-xl font-semibold">Pendientes</h2>
          <RegistryList kind="consultations" scope="home-pending" pending compact={3} />
        </section>
        <section>
          <h2 className="mb-3 text-xl font-semibold">Consultas recientes</h2>
          <RegistryList kind="consultations" scope="home-recent" compact={5} />
        </section>
      </div>
    )
  return <RegistryList kind="consultations" />
}
