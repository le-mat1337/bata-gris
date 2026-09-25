import { ConsultationList } from "@/components/consultations/consultation-list"
export default async function ConsultationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value,
    ]),
  )
  return <ConsultationList key={JSON.stringify(params)} initialParams={params} />
}
