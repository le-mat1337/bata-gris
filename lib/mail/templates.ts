import { DEFAULT_LOCALE, LOCALE_PARAM, type AppLocale } from "@/lib/i18n/config"
import { translator } from "@/lib/i18n/translator"
import { expiryDay, firstName } from "./format"

/**
 * Plantillas de los mails transaccionales (ADR-034). Solo llevan el nombre de quien recibe, quién
 * invita, el enlace de un solo uso y su vencimiento: nunca el nombre de la persona cuidada ni nada
 * clínico (como la invitación de cuidado, que no muestra datos del paciente antes de entrar, CU-01).
 * Idiomas (ADR-042): cada plantilla acepta `locale` (por defecto es-AR) para el texto, la fecha y `<html lang>`;
 * en inglés el enlace lleva ?lang=en-US para que la invitación o el restablecimiento se abran en inglés.
 */
export type Mail = { subject: string; text: string; html: string }
export { expiryDay, firstName }

type Portal = "staff" | "care"
type LinkMail = { name: string; link: string; expiresAt: string; locale?: AppLocale }
type MailT = ReturnType<typeof translator<"mail">>

// La marca no se traduce: «BataGris» del lado médico, «Bata Gris» en el cuidado.
const BRAND: Record<Portal, { name: string; color: string; ink: string }> = {
  staff: { name: "BataGris", color: "#4f46e5", ink: "#1e293b" },
  care: { name: "Bata Gris", color: "#3a67cf", ink: "#2a2148" },
}
const WEB_BRAND = "La Bata Gris"

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)

// El proxy guarda ?lang= en la cookie de quien todavía no tiene sesión: la página del enlace abre en ese idioma.
function localizedLink(link: string, locale: AppLocale) {
  if (locale === DEFAULT_LOCALE) return link
  try {
    const url = new URL(link)
    url.searchParams.set(LOCALE_PARAM, locale)
    return url.toString()
  } catch {
    return link
  }
}

function compose(portal: Portal, locale: AppLocale, t: MailT, subject: string, greeting: string, lines: string[], action: string, link: string, closing: string[]): Mail {
  const brand = BRAND[portal]
  const text = [greeting, "", ...lines, "", `${action}: ${link}`, "", ...closing, "", `— ${brand.name}`].join("\n")
  const paragraph = (line: string) => `<p style="margin:0 0 16px">${escape(line)}</p>`
  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;padding:24px 12px;background:#f5f4fb;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:${brand.ink}">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;border-top:4px solid ${brand.color};padding:28px 24px">
<p style="margin:0 0 20px;font-weight:700;font-size:18px">${escape(brand.name)}</p>
${paragraph(greeting)}${lines.map(paragraph).join("")}
<p style="margin:24px 0"><a href="${escape(link)}" style="display:inline-block;background:${brand.color};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">${escape(action)}</a></p>
<p style="margin:0 0 16px;font-size:14px;color:#4f5b70">${escape(t("copyLink"))}<br><span style="word-break:break-all">${escape(link)}</span></p>
${closing.map((line) => `<p style="margin:0 0 8px;font-size:14px;color:#4f5b70">${escape(line)}</p>`).join("")}
</div></body></html>`
  return { subject, text, html }
}

/** Mail con enlace de un solo uso: saludo por el nombre, el texto de cada plantilla y el vencimiento. */
function linkMail(portal: Portal, mail: LinkMail, parts: (t: MailT, brand: string) => { subject: string; lines: string[]; action: string }): Mail {
  const locale = mail.locale ?? DEFAULT_LOCALE
  const t = translator(locale, "mail")
  const { subject, lines, action } = parts(t, BRAND[portal].name)
  const closing = [t("personal", { date: expiryDay(mail.expiresAt, locale) }), t("ignore")]
  return compose(portal, locale, t, subject, t("greeting", { name: firstName(mail.name) }), lines, action, localizedLink(mail.link, locale), closing)
}

export function staffInviteMail(mail: LinkMail): Mail {
  return linkMail("staff", mail, (t, brand) => ({
    subject: t("inviteSubject", { brand }),
    lines: [t("staffInvite.body")],
    action: t("staffInvite.action"),
  }))
}

export function staffResetMail(mail: LinkMail): Mail {
  return linkMail("staff", mail, (t, brand) => ({
    subject: t("reset.subject", { brand }),
    lines: [t("reset.body", { brand })],
    action: t("reset.action"),
  }))
}

/** Invitación a un círculo de cuidado. `inviter` null = administración. */
export function careInviteMail({ inviter, ...mail }: LinkMail & { inviter: string | null }): Mail {
  return linkMail("care", mail, (t, brand) => ({
    subject: inviter ? t("careInvite.subjectFrom", { inviter }) : t("inviteSubject", { brand }),
    lines: [inviter ? t("careInvite.bodyFrom", { inviter }) : t("careInvite.bodyTeam")],
    action: t("careInvite.action"),
  }))
}

/** Invitación al portal sin ficha: la persona carga después a quien cuida (ADR-034). */
export function careAccountInviteMail(mail: LinkMail): Mail {
  return linkMail("care", mail, (t, brand) => ({
    subject: t("inviteSubject", { brand }),
    lines: [t("careAccountInvite.intro"), t("careAccountInvite.next")],
    action: t("careAccountInvite.action"),
  }))
}

export function careResetMail(mail: LinkMail): Mail {
  return linkMail("care", mail, (t, brand) => ({
    subject: t("reset.subject", { brand }),
    lines: [t("reset.body", { brand })],
    action: t("reset.action"),
  }))
}

/**
 * Fase B (ADR-036): aviso de una consulta del formulario de la landing a info@labatagris.com. Lleva lo que escribió
 * quien consulta, escapado; el asunto no admite saltos de línea y se acota. Es un aviso interno para el equipo: va
 * siempre en español, en cualquier idioma de la landing (ADR-042).
 */
export function webConsultaMail({
  perfil,
  nombre,
  campos,
  mensaje,
}: {
  perfil: "Profesional" | "Familiar" | "Empresa"
  nombre: string
  campos: [string, string][]
  mensaje: string | null
}): Mail {
  const t = translator(DEFAULT_LOCALE, "mail")
  const limpio = nombre.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)
  const subject = t("webInquiry.subject", { profile: perfil, name: limpio })
  const filas: [string, string][] = [[t("webInquiry.profile"), perfil], [t("webInquiry.name"), nombre], ...campos]
  const text = [
    t("webInquiry.intro"),
    "",
    ...filas.map(([k, v]) => `${k}: ${v}`),
    ...(mensaje ? ["", `${t("webInquiry.message")}:\n${mensaje}`] : []),
    "",
    `— ${WEB_BRAND}`,
  ].join("\n")
  const fila = ([k, v]: [string, string]) =>
    `<tr><th style="text-align:left;vertical-align:top;padding:6px 12px 6px 0;color:#625a7a;font-weight:600">${escape(k)}</th><td style="padding:6px 0;white-space:pre-wrap">${escape(v)}</td></tr>`
  const html = `<!doctype html><html lang="${DEFAULT_LOCALE}"><body style="margin:0;padding:24px 12px;background:#f3f0fa;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:#2a2148">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;border-top:4px solid #b794d3;padding:28px 24px">
<p style="margin:0 0 20px;font-weight:700;font-size:18px">${escape(t("webInquiry.header"))}</p>
<table style="border-collapse:collapse;width:100%">${filas.map(fila).join("")}</table>
${mensaje ? `<p style="margin:20px 0 6px;font-weight:600">${escape(t("webInquiry.message"))}</p><p style="margin:0;white-space:pre-wrap">${escape(mensaje)}</p>` : ""}
<p style="margin:24px 0 0;font-size:14px;color:#625a7a">${escape(t("webInquiry.footer"))}</p>
</div></body></html>`
  return { subject, text, html }
}
