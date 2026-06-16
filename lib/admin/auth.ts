import "server-only"

import { notFound } from "next/navigation"
import type { User } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { ADMIN_EMAILS_ENV } from "@/lib/brand"

/**
 * Guard de admin para /admin y sus server actions.
 *
 * La decisión "¿es admin?" se toma con el cliente NORMAL (anon key + cookies de
 * sesión + RLS), NUNCA con service role: un usuario solo puede leer su propia
 * fila de `admin_users` (policy "admin reads own admin row"). El service role
 * queda reservado para ejecutar acciones admin ya autorizadas, no para decidir.
 *
 * Bootstrap opcional para local/demo: BATAGRIS_ADMIN_EMAILS (lista separada por
 * comas). Si el email del usuario está ahí, se lo trata como admin aunque no tenga
 * fila en `admin_users`. Es TEMPORAL: en cloud el camino preferido es insertar el
 * auth.users.id en `admin_users` manualmente (ver docs/DEPLOYMENT.md). Esta env
 * es server-side y NUNCA debe exponerse con prefijo NEXT_PUBLIC_.
 */

export async function getCurrentUser(): Promise<User | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user
}

function bootstrapAdminEmails(): string[] {
  return (process.env[ADMIN_EMAILS_ENV] ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

export async function isCurrentUserAdmin(): Promise<boolean> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return false

  // Bootstrap por env (local/demo): match case-insensitive del email.
  const email = user.email?.toLowerCase()
  if (email && bootstrapAdminEmails().includes(email)) {
    return true
  }

  // Camino real: fila propia en admin_users (RLS lo restringe a la del usuario).
  const { data, error } = await supabase
    .from("admin_users")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle()

  if (error) {
    // Sin detalles internos ni PII en logs: solo el código de error.
    console.error("[admin/auth] admin lookup failed", { code: error.code })
    return false
  }

  return Boolean(data)
}

/**
 * Exige sesión + admin. Si no, `notFound()` (404) para no revelar que /admin
 * existe a usuarios sin permiso. Devuelve el usuario autenticado si es admin.
 */
export async function requireAdmin(): Promise<User> {
  const user = await getCurrentUser()
  if (!user) {
    notFound()
  }
  const isAdmin = await isCurrentUserAdmin()
  if (!isAdmin) {
    notFound()
  }
  return user
}
