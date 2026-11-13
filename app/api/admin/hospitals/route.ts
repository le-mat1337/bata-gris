import { z } from "zod"
import { getLocale } from "next-intl/server"
import { isCurrentUserAdmin, getCurrentUser } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { deactivateDoctor, reactivateDoctor } from "@/lib/admin/doctors"
import { privateJson } from "@/lib/patients/server"
import { apiError } from "@/lib/care/server"
const schema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("hospital"),
      id: z.string().uuid().optional(),
      name: z.string().trim().min(2).max(160),
      zone: z.string().min(1).max(100),
      active: z.boolean(),
    })
    .strict(),
  z.object({ kind: z.literal("account"), id: z.string().uuid(), active: z.boolean() }).strict(),
])
export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) return apiError(404, "admin.errors.notAvailable")
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return apiError(400, "admin.errors.invalidData")
  const v = parsed.data,
    client = createAdminClient()
  if (v.kind === "hospital") {
    const locale = await getLocale()
    try {
      new Intl.DateTimeFormat(locale, { timeZone: v.zone }).format()
    } catch {
      return apiError(400, "admin.errors.invalidZone")
    }
    const values = { name: v.name, zone: v.zone, active: v.active }
    const result = v.id
      ? await client.from("hospitals").update(values).eq("id", v.id).select("id").single()
      : await client.from("hospitals").insert(values).select("id").single()
    if (result.error) return apiError(409, "admin.errors.hospitalSaveFailed")
    await client
      .from("hospital_audit")
      .insert({
        hospital_id: result.data.id,
        actor_id: user.id,
        entity_id: result.data.id,
        action: v.id ? "hospital_updated" : "hospital_created",
        details: values,
      })
  } else {
    const target = await client
      .from("staff_profiles")
      .select("role,hospital_id")
      .eq("user_id", v.id)
      .single()
    if (target.error) return apiError(404, "admin.errors.accountUnavailable")
    if (v.id === user.id && !v.active) return apiError(409, "admin.errors.ownAccount")
    if (target.data.role === "doctor") {
      if (!(await (v.active ? reactivateDoctor : deactivateDoctor)(v.id, user.id)))
        return apiError(409, "admin.errors.statusFailed")
    } else {
      const result = await client
        .from("staff_profiles")
        .update({ deactivated_at: v.active ? null : new Date().toISOString() })
        .eq("user_id", v.id)
      if (result.error) return apiError(503, "admin.errors.statusFailed")
      if (!v.active)
        await client
          .from("password_reset_requests")
          .update({ status: "revoked" })
          .eq("doctor_id", v.id)
          .eq("status", "pending")
    }
    await client
      .from("hospital_audit")
      .insert({
        hospital_id: target.data.hospital_id,
        actor_id: user.id,
        entity_id: v.id,
        action: v.active ? "staff_reactivated" : "staff_deactivated",
      })
  }
  return privateJson({ ok: true })
}
