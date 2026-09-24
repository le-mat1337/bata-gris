import Link from "next/link"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConsultationList } from "@/components/consultations/consultation-list"

export default async function ConsultationsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Consultas</h1>
        <Button asChild>
          <Link href="/consultations/new">
            <Plus aria-hidden="true" />
            Nueva consulta
          </Link>
        </Button>
      </div>
      <ConsultationList pending={status === "pending"} />
    </div>
  )
}
