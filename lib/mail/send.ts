import "server-only"

import fs from "node:fs/promises"
import path from "node:path"
import { randomUUID } from "node:crypto"
import type { Mail } from "./templates"

/**
 * Envío de mails transaccionales (ADR-034) con la API de Resend, sin SDK. Nunca lanza: quien
 * llama sigue mostrando el enlace para compartir si el mail no sale. Los logs llevan solo el
 * motivo y el estado HTTP: nunca direcciones, nombres ni enlaces.
 *
 * - Sin `RESEND_API_KEY` el envío queda desactivado (`reason: "disabled"`).
 * - `MAIL_OUTBOX_DIR` (solo pruebas locales) escribe cada mail como JSON en ese directorio en vez
 *   de enviarlo, para que los recorridos de navegador abran el enlace recibido.
 */
export type MailResult = { ok: true } | { ok: false; reason: "disabled" | "error" }

// i18n-ignore: remitente (marca y dirección), no se traduce
const DEFAULT_FROM = "BataGris <no-reply@labatagris.com>"

/** Hay envío configurado: sin él, «¿Olvidaste tu contraseña?» no puede prometer un mail. */
export function mailEnabled() {
  return Boolean(process.env.MAIL_OUTBOX_DIR || process.env.RESEND_API_KEY)
}

/** `replyTo`: a quién responde quien recibe (las consultas de la landing responden a quien consultó). */
export async function sendMail(to: string, mail: Mail, opts: { replyTo?: string } = {}): Promise<MailResult> {
  const outbox = process.env.MAIL_OUTBOX_DIR
  if (outbox) {
    try {
      await fs.mkdir(outbox, { recursive: true })
      await fs.writeFile(path.join(outbox, `${Date.now()}-${randomUUID()}.json`), JSON.stringify({ to, ...mail, ...(opts.replyTo ? { replyTo: opts.replyTo } : {}) }), { mode: 0o600 })
      return { ok: true }
    } catch {
      console.error("[mail] outbox write failed")
      return { ok: false, reason: "error" }
    }
  }
  const key = process.env.RESEND_API_KEY
  if (!key) return { ok: false, reason: "disabled" }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || DEFAULT_FROM,
        to: [to],
        reply_to: opts.replyTo || process.env.MAIL_REPLY_TO || undefined,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    })
    if (response.ok) return { ok: true }
    console.error("[mail] send failed", { status: response.status })
    return { ok: false, reason: "error" }
  } catch {
    console.error("[mail] send failed", { status: "network" })
    return { ok: false, reason: "error" }
  }
}
