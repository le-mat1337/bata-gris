/** Lectura fresca con sesión/RLS; nunca persiste ni registra el contenido. */
export async function readConsultation(id: string) {
  const response = await fetch(`/api/consultations/${id}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  })
  if (response.status === 401)
    throw new Error(
      "Tu sesión venció. Volvé a ingresar; el trabajo temporal no se recupera si cerrás esta pestaña.",
    )
  if (!response.ok)
    throw new Error(
      "No se pudo consultar el estado real. Conservá esta pestaña y volvé a comprobar antes de reenviar.",
    )
  const data = await response.json()
  if (!data.consultation?.status) throw new Error("No se pudo verificar el estado de la consulta.")
  return data.consultation as {
    status: string
    clinical_summary: string | null
    summary_confirmed_at: string | null
    analysis_attempt_state?: string | null
  }
}
