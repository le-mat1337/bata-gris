// Mails del piloto (ADR-034): plantillas con nombre, enlace y vencimiento, HTML escapado y sin datos
// de la persona cuidada; `sendMail` sin clave queda desactivado y con MAIL_OUTBOX_DIR escribe el
// mail en un archivo en vez de enviarlo. Sin red ni base de datos.
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Module from "node:module"
import { load } from "./lib/load-ts.mjs"

const loadModule = Module._load
Module._load = function (request, ...rest) {
  return request === "server-only" ? {} : loadModule.call(this, request, ...rest)
}
const t = load("lib/mail/templates.ts")
const { sendMail, mailEnabled } = load("lib/mail/send.ts")

const link = "https://batagris.vercel.app/invite/AbC_123-xyz"
const expiresAt = "2026-11-16T18:31:00.000Z"
for (const [mail, subject, action] of [
  [t.staffInviteMail({ name: "Dra. Lucía Pérez", link, expiresAt }), "Tu invitación a BataGris", "Activar mi cuenta"],
  [t.staffResetMail({ name: "Dra. Lucía Pérez", link, expiresAt }), "Elegí una contraseña nueva para BataGris", "Elegir contraseña nueva"],
  [t.careInviteMail({ name: "Lucía Pérez", link, expiresAt, inviter: null }), "Tu invitación a Bata Gris", "Aceptar la invitación"],
  [t.careInviteMail({ name: "Lucía Pérez", link, expiresAt, inviter: "Marta Gómez" }), "Marta Gómez te invitó a Bata Gris", "Aceptar la invitación"],
  [t.careResetMail({ name: "Lucía Pérez", link, expiresAt }), "Elegí una contraseña nueva para Bata Gris", "Elegir contraseña nueva"],
]) {
  assert.equal(mail.subject, subject)
  assert(mail.text.startsWith("Hola Lucía:"), "Saluda por el nombre, sin título")
  assert(mail.text.includes(`${action}: ${link}`) && mail.html.includes(`href="${link}"`), "Enlace en texto y HTML")
  assert(mail.text.includes("vence el 16 de noviembre"), "Vencimiento en la zona del hospital")
  assert(!/paciente|diagn|consulta m[eé]dica de/i.test(mail.text), "Nada clínico ni de la persona cuidada")
}
const hostile = t.careInviteMail({ name: "<b>Ana</b>", link, expiresAt, inviter: `"><script>x</script>` })
assert(!hostile.html.includes("<script>") && !hostile.html.includes("<b>Ana</b>"), "HTML escapado")
assert.equal(t.firstName("Dr. Juan Carlos Gil"), "Juan")

// Fase B (ADR-036): aviso de una consulta de la landing a info@labatagris.com.
for (const [perfil, nombre] of [["Profesional", "Ana Pérez"], ["Familiar", "Bea Gómez"], ["Empresa", "Carla Ruiz"]]) {
  const m = t.webConsultaMail({ perfil, nombre, campos: [["País", "Argentina"]], mensaje: null })
  assert.equal(m.subject, `Nueva consulta – ${perfil} – ${nombre}`)
}
const web = t.webConsultaMail({ perfil: "Familiar", nombre: "<b>Ana</b>\nBcc: x@y.z", campos: [["¿A quién cuidás?", "<img src=x onerror=alert(1)>"], ["Mail o WhatsApp", "ana@example.test"]], mensaje: "Hola\n<script>x</script>" })
assert(!/[\r\n]/.test(web.subject), "el asunto no lleva saltos de línea")
assert(web.subject.startsWith("Nueva consulta – Familiar – <b>Ana</b> Bcc"), web.subject)
assert(!web.html.includes("<b>Ana</b>") && !web.html.includes("<img src=x") && !web.html.includes("<script>"), "HTML escapado")
assert(web.text.includes("¿A quién cuidás?: <img src=x onerror=alert(1)>") && web.text.includes("Mensaje:\nHola"), "texto con campos y mensaje")
assert(t.webConsultaMail({ perfil: "Empresa", nombre: "N".repeat(300), campos: [], mensaje: null }).subject.length <= 120, "asunto acotado")

const saved = { key: process.env.RESEND_API_KEY, outbox: process.env.MAIL_OUTBOX_DIR }
delete process.env.RESEND_API_KEY
delete process.env.MAIL_OUTBOX_DIR
assert.deepEqual(await sendMail("a@example.invalid", t.staffResetMail({ name: "Ana", link, expiresAt })), { ok: false, reason: "disabled" })
assert.equal(mailEnabled(), false, "Sin envío, la recuperación vuelve a administración")
const outbox = fs.mkdtempSync(path.join(os.tmpdir(), "batagris-outbox-"))
process.env.MAIL_OUTBOX_DIR = outbox
assert.equal(mailEnabled(), true)
try {
  assert.deepEqual(await sendMail("a@example.invalid", t.staffResetMail({ name: "Ana", link, expiresAt })), { ok: true })
  const [file] = fs.readdirSync(outbox)
  const written = JSON.parse(fs.readFileSync(path.join(outbox, file), "utf8"))
  assert.equal(written.to, "a@example.invalid")
  assert(written.text.includes(link))
  assert.equal(fs.statSync(path.join(outbox, file)).mode & 0o777, 0o600, "Solo legible por el dueño")
  assert.equal(written.replyTo, undefined, "sin respuesta por mensaje, no se escribe")
  fs.rmSync(path.join(outbox, file))
  assert.deepEqual(await sendMail("info@example.invalid", web, { replyTo: "ana@example.test" }), { ok: true })
  const [file2] = fs.readdirSync(outbox)
  assert.equal(JSON.parse(fs.readFileSync(path.join(outbox, file2), "utf8")).replyTo, "ana@example.test", "responder a quien consultó")
} finally {
  fs.rmSync(outbox, { recursive: true, force: true })
  if (saved.key) process.env.RESEND_API_KEY = saved.key
  if (saved.outbox) process.env.MAIL_OUTBOX_DIR = saved.outbox
  else delete process.env.MAIL_OUTBOX_DIR
}
console.log("check-mail-templates: ok")
