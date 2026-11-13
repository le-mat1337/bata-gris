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
// ADR-042: cada código apunta a una clave de messages/*, que se traduce en el borde con el idioma del pedido.
const { fullTranslator } = load("lib/i18n/translator.ts")
const es = fullTranslator("es-AR"), en = fullTranslator("en-US")
for (const code of codes) assert(m.memberInviteMessages[code], `Falta mensaje para ${code}`)
for (const key of Object.values(m.memberInviteMessages)) {
  assert.notEqual(es(key), key, `La clave ${key} existe en español`)
  assert.doesNotMatch(es(key), /enviad|enviamos|te avisamos/i, "Bata Gris no envía invitaciones")
  assert.doesNotMatch(en(key), /\bsent\b|we emailed|we'll (?:let you know|notify)/i, "Tampoco en inglés")
}
assert.match(m.memberInviteLink("abc"), /^\/invite\/care\/abc$/)
console.log("check-care-member-invites: ok")
