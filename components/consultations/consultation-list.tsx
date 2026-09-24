"use client"
import { RegistryList } from "@/components/patients/registry-list"
export function ConsultationList({ pending = false }: { pending?: boolean }) {
  return <RegistryList kind="consultations" pending={pending} scope={pending ? "consultations-pending" : undefined} />
}
