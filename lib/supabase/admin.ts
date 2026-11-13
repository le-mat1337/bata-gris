import "server-only"

import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js"

/**
 * ⚠️⚠️⚠️  CLIENTE SERVICE ROLE — BYPASEA ROW LEVEL SECURITY  ⚠️⚠️⚠️
 *
 * Usa SUPABASE_SERVICE_ROLE_KEY: ignora TODAS las policies de RLS y tiene acceso
 * total a la base y a Supabase Auth Admin (crear/borrar usuarios). Es el único
 * cliente de la web autorizado a usarlo. El worker privado de voz tiene
 * su propio cliente acotado a trabajos de la cola.
 *
 * USAR SOLO para user-management/tareas admin justificadas:
 *   - aceptación de invitaciones (crear el auth user + RPC accept_doctor_invitation)
 *   - lectura/escritura de invitaciones y doctores desde el panel /admin, SIEMPRE
 *     detrás de requireAdmin() (la decisión de admin la toma lib/admin/auth.ts con
 *     anon key + sesión, NO este cliente).
 *
 * NUNCA importar este módulo desde:
 *   - client components (lo impide `import "server-only"`)
 *   - route handlers clínicos: /api/consultations y subrutas. Esos van con anon key + sesión + RLS.
 *
 * Importadores legítimos: lib/admin/* (server-only), app/invite/[token]/actions.ts
 * y bootstrap de perfil en app/profile/actions.ts, exclusivamente tras requireAdmin().
 * CU-01: lib/care/admin.ts verifica usuario/admin antes de cada operación. La
 * provisión de invitaciones/reset de cuidado usa tokens hash y RPC service-only;
 * nunca se usa para lecturas personales de contenido /api/care/*.
 * CU-05: assistance-server.ts autentica con sesión ordinaria y solo reserva/completa
 * operaciones de asistencia con care_assist_begin/complete (actor/lease acotados,
 * permiso revalidado en DB). No lee tablas ni consultas con este cliente.
 * CU-06: reminder-server y worker usan únicamente RPC de asociación de navegador
 * y claim/authorize/finish de avisos; sesión/origen o credencial propia antes de llamar.
 * Sin lecturas privilegiadas de salud ni cola clínica reutilizada.
 */
export function createAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceRoleKey) {
    // Mensaje claro server-side; nunca se imprime el valor de la key.
    throw new Error(
      // i18n-ignore: error de configuración para desarrolladores, no se muestra a nadie.
      "Falta configuración del cliente admin de Supabase (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).",
    )
  }

  return createSupabaseClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}
