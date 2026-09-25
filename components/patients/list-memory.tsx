"use client"
import { createContext, useContext, useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import type { ViewCache } from "@/lib/view-cache"
const ViewCacheContext = createContext<ViewCache | null>(null)
export function useViewCache() {
  const shared = useContext(ViewCacheContext)
  const [fallback] = useState(() => new Map() as ViewCache)
  return shared || fallback
}
export type Cursor = { date: string; id: string }
export type Filters = {
  query: string
  status?: string
  from?: string
  to?: string
  before?: string
  cursor?: Cursor | null
}
export type ListMemory = {
  filters: Filters
  pages: (Cursor | null)[]
  scroll: number
  focus?: string
}
export type DirectoryMemory = {
  selected?: string | null
  modal?: "read" | "edit" | "history" | null

  day?: string
  query: string
  filter: "all" | "pending" | "followup"
  sort: "latest" | "name" | "recent"
  before?: string
  pages: (import("@/lib/patients/directory").DirectoryCursor | null)[]
  scroll: number
  focus?: string
}
const ConsultationCacheContext = createContext<Map<
  string,
  import("@/lib/consultations/directory").DirectoryCacheEntry
> | null>(null)
export function useConsultationCache() {
  return useContext(ConsultationCacheContext)
}
const ConsultationDirectoryContext = createContext<Map<
  string,
  import("@/lib/consultations/directory").ConsultationDirectoryMemory
> | null>(null)
export function useConsultationDirectoryMemory() {
  return useContext(ConsultationDirectoryContext)
}
export type PatientWorkspace = {
  quickScroll: number
  history?: import("@/lib/patients/history").HistoryMemory
}
const PatientWorkspaceContext = createContext<Map<string, PatientWorkspace> | null>(null)
export function usePatientWorkspace() {
  return useContext(PatientWorkspaceContext)
}
const DirectoryContext = createContext<Map<string, DirectoryMemory> | null>(null)
export function useDirectoryMemory() {
  return useContext(DirectoryContext)
}
const Context = createContext<Map<string, ListMemory> | null>(null)
/** Memoria del layout autenticado; nunca storage. Caché de consultas acotada a esta sesión. */
export function ListMemoryProvider({ children }: { children: React.ReactNode }) {
  const [consultationCache] = useState(
    () => new Map<string, import("@/lib/consultations/directory").DirectoryCacheEntry>(),
  )
  const [viewCache] = useState(() => new Map() as ViewCache)
  const pathname = usePathname()
  useEffect(() => {
    // Any entry into creation/detail may change clinical data, even from Patients or Home.
    if (pathname.startsWith("/consultations/") || pathname.startsWith("/patients/")) {
      for (const entry of viewCache.values()) entry.updatedAt = 0
      for (const entry of consultationCache.values()) entry.updatedAt = 0
    }
  }, [pathname, consultationCache, viewCache])
  const [memory] = useState(() => new Map<string, ListMemory>())
  const [consultations] = useState(
    () => new Map<string, import("@/lib/consultations/directory").ConsultationDirectoryMemory>(),
  )
  const [patientWorkspace] = useState(() => new Map<string, PatientWorkspace>())
  const [directory] = useState(() => new Map<string, DirectoryMemory>())
  return (
    <ViewCacheContext.Provider value={viewCache}>
      <ConsultationCacheContext.Provider value={consultationCache}>
        <ConsultationDirectoryContext.Provider value={consultations}>
          <DirectoryContext.Provider value={directory}>
            <PatientWorkspaceContext.Provider value={patientWorkspace}>
              <Context.Provider value={memory}>{children}</Context.Provider>
            </PatientWorkspaceContext.Provider>
          </DirectoryContext.Provider>
        </ConsultationDirectoryContext.Provider>
      </ConsultationCacheContext.Provider>
    </ViewCacheContext.Provider>
  )
}
export function useListMemory() {
  return useContext(Context)
}
