import { Registro } from "@/components/care/proto/onboarding"
export default async function PerfilPage({ searchParams }: { searchParams: Promise<{ nuevo?: string }> }) {
  return <Registro nuevo={(await searchParams).nuevo === "1"} />
}
