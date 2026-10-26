// Contratos de las invitaciones creadas por integrantes del círculo (CU-10, feedback de la CEO).
// Sin red ni base: valida comandos, lecturas y que cada código SQL tenga su mensaje en español.
import assert from "node:assert/strict"
import fs from "node:fs"
import { load } from "./lib/load-ts.mjs"
const m = load("lib/care/member-invitations.ts")
const id = "95000000-0000-4000-8000-000000000001"
const invite = { kind: "member_invite", operationId: id, email: "  Tia+Prueba@Example.Invalid ", name: "Tía Prueba", relationship: "Tía" }
const parsed = m.memberCommandSchema.parse(invite)
assert.equal(parsed.email, "tia+prueba@example.invalid", "Mail normalizado como en CU-01")
// El integrante nunca elige rol, autorización, referencia ni membresía de origen: los fija el servidor.
for (const extra of [{ role: "patient" }, { role: "caregiver" }, { authorizedBy: "patient" }, { authorizationReference: "Referencia inventada" }, { invitedByMembership: id }, { circleId: id }, { identityVerified: true }])
  assert(!m.memberCommandSchema.safeParse({ ...invite, ...extra }).success, `Campo extra rechazado: ${Object.keys(extra)[0]}`)
for (const bad of [{ name: "x" }, { name: "x".repeat(121) }, { relationship: "" }, { relationship: "y".repeat(121) }, { email: "sin-arroba" }, { operationId: "no-uuid" }])
  assert(!m.memberCommandSchema.safeParse({ ...invite, ...bad }).success, `Inválido: ${JSON.stringify(bad).slice(0, 40)}`)
assert(m.memberCommandSchema.safeParse({ kind: "member_revoke_invitation", operationId: id, invitationId: id }).success)
assert(!m.memberCommandSchema.safeParse({ kind: "member_revoke_invitation", operationId: id }).success)
assert(m.memberCommandSchema.safeParse({ kind: "member_leave", operationId: id }).success)
assert(!m.memberCommandSchema.safeParse({ kind: "member_leave", operationId: id, membershipId: id }).success, "La baja es siempre del propio vínculo")
assert(!m.memberCommandSchema.safeParse({ kind: "invite", operationId: id }).success, "No acepta comandos administrativos")
// Lectura: mail siempre enmascarado y estados acotados.
const item = { id, name: "Tía Prueba", maskedEmail: "t•••@e•••.invalid", status: "pending", createdAt: "2026-10-26T10:00:00Z", expiresAt: "2026-11-09T10:00:00Z", createdByName: "Camila", self: true }
assert(m.memberInvitationsReadSchema.safeParse({ status: 200, items: [item] }).success)
assert(!m.memberInvitationsReadSchema.safeParse({ status: 200, items: [{ ...item, email: "tia@example.invalid" }] }).success, "La lectura no puede traer el mail completo")
assert(!m.memberInvitationsReadSchema.safeParse({ status: 200, items: [{ ...item, status: "sent" }] }).success)
// Cada código que devuelven las RPC tiene mensaje; ninguno promete un envío.
const sql = fs.readFileSync("supabase/migrations/202610260001_care_member_invitations.sql", "utf8")
const codes = new Set([...sql.matchAll(/"code":"([a-z_]+)"/g)].map((x) => x[1]))
assert(codes.size >= 8, "La migración declara sus códigos")
for (const code of codes) assert(m.memberInviteMessages[code], `Falta mensaje para ${code}`)
for (const text of Object.values(m.memberInviteMessages)) assert.doesNotMatch(text, /enviad|enviamos|te avisamos/i, "Bata Gris no envía invitaciones")
assert.match(m.memberInviteLink("abc"), /^\/invite\/care\/abc$/)
console.log("check-care-member-invites: ok")
