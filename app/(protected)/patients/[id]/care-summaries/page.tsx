import Link from "next/link"
import { notFound } from "next/navigation"
import { clinicalSession } from "@/lib/clinical/server"
import { z } from "zod"
import { MedicalCareSummaries } from "@/components/care/medical-summaries"
import "@/components/care/summary.css"
export const dynamic = "force-dynamic"
export default async function CareSummariesPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) notFound()
  const auth = await clinicalSession(id)
  if (auth.response) notFound()
  const { data, error } = await auth.client
    .from("patients")
    .select("id,full_name")
    .eq("id", id)
    .maybeSingle()
  if (error || !data) notFound()
  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:p-8">
      <Link
        className="inline-flex min-h-11 items-center text-primary underline"
        href={`/patients/${id}`}
      >
        Volver a la ficha
      </Link>
      <h1 className="page-banner tone-patient break-words text-3xl font-semibold">
        Resúmenes del cuidado
      </h1>
      <p>{data.full_name}</p>
      <MedicalCareSummaries key={id} patientId={id} />
    </main>
  )
}
