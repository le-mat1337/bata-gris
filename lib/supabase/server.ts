import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"

/**
 * Cliente Supabase para Server Components y route handlers, ligado a la
 * sesión del médico vía cookies. La identidad SIEMPRE sale de la sesión,
 * nunca de parámetros del cliente.
 *
 * Nota: usa la anon key + sesión (sujeta a RLS). El service role queda
 * deliberadamente fuera de este módulo; si alguna tarea administrativa lo
 * necesita, debe justificarse por separado (ver docs/SECURITY_AND_PRIVACY.md).
 */
export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            )
          } catch {
            // Llamado desde un Server Component: las cookies se setean en
            // middleware/route handlers; se puede ignorar acá.
          }
        },
      },
    },
  )
}
