"use client"
import { createContext, useContext, useState } from "react"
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
  day?: string
  query: string
  filter: "all" | "pending" | "followup"
  sort: "latest" | "name" | "recent"
  before?: string
  pages: (import("@/lib/patients/directory").DirectoryCursor | null)[]
  scroll: number
  focus?: string
}
const DirectoryContext = createContext<Map<string, DirectoryMemory> | null>(
  null,
)
export function useDirectoryMemory() {
  return useContext(DirectoryContext)
}
const Context = createContext<Map<string, ListMemory> | null>(null)
/** Solo filtros/posición en memoria del layout autenticado; nunca storage, URLs ni resultados. */
export function ListMemoryProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [memory] = useState(() => new Map<string, ListMemory>())
  const [directory] = useState(() => new Map<string, DirectoryMemory>())
  return (
    <DirectoryContext.Provider value={directory}>
      <Context.Provider value={memory}>{children}</Context.Provider>
    </DirectoryContext.Provider>
  )
}
export function useListMemory() {
  return useContext(Context)
}
