import Link from "next/link"
import { Button } from "@/components/ui/button"
import { RegistryList } from "@/components/patients/registry-list"
export default function PatientsPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold">Pacientes</h1>
        <Button asChild>
          <Link href="/patients/new">Nueva ficha</Link>
        </Button>
      </div>
      <p>
        Buscá y verificá la identidad antes de seleccionar. Las coincidencias de nombre o documento no
        fusionan fichas.
      </p>
      <RegistryList kind="patients" />
    </div>
  )
}
