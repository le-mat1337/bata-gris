import { createBrowserClient } from "@supabase/ssr"

/**
 * Cliente Supabase para el browser. Usa la anon key (protegida por RLS).
 * Nunca usar SUPABASE_SERVICE_ROLE_KEY acá.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )
}
