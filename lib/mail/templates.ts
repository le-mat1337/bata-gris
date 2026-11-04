/**
 * Plantillas de los mails transaccionales (ADR-034). Solo llevan el nombre de quien recibe, quién
 * invita, el enlace de un solo uso y su vencimiento: nunca el nombre de la persona cuidada ni nada
 * clínico (como la invitación de cuidado, que no muestra datos del paciente antes de entrar, CU-01).
 */
export type Mail = { subject: string; text: string; html: string }

type Portal = "staff" | "care"
type LinkMail = { name: string; link: string; expiresAt: string }

const BRAND: Record<Portal, { name: string; color: string; ink: string }> = {
  staff: { name: "BataGris", color: "#4f46e5", ink: "#1e293b" },
  care: { name: "Bata Gris", color: "#3a67cf", ink: "#2a2148" },
}

/** «16 de noviembre» en la zona del hospital. */
export function expiryDay(iso: string) {
  return new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Tucuman", day: "numeric", month: "long" }).format(new Date(iso))
}

export const firstName = (name: string) => name.replace(/^(Dr|Dra)\.?\s+/i, "").trim().split(/\s+/)[0] || name

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)

function compose(portal: Portal, subject: string, greeting: string, lines: string[], action: string, link: string, closing: string[]): Mail {
  const brand = BRAND[portal]
  const text = [greeting, "", ...lines, "", `${action}: ${link}`, "", ...closing, "", `— ${brand.name}`].join("\n")
  const paragraph = (line: string) => `<p style="margin:0 0 16px">${escape(line)}</p>`
  const html = `<!doctype html><html lang="es"><body style="margin:0;padding:24px 12px;background:#f5f4fb;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:${brand.ink}">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;border-top:4px solid ${brand.color};padding:28px 24px">
<p style="margin:0 0 20px;font-weight:700;font-size:18px">${escape(brand.name)}</p>
${paragraph(greeting)}${lines.map(paragraph).join("")}
<p style="margin:24px 0"><a href="${escape(link)}" style="display:inline-block;background:${brand.color};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">${escape(action)}</a></p>
<p style="margin:0 0 16px;font-size:14px;color:#4f5b70">Si el botón no funciona, copiá este enlace en el navegador:<br><span style="word-break:break-all">${escape(link)}</span></p>
${closing.map((line) => `<p style="margin:0 0 8px;font-size:14px;color:#4f5b70">${escape(line)}</p>`).join("")}
</div></body></html>`
  return { subject, text, html }
}

const personal = (expiresAt: string) => [`El enlace es personal, sirve una sola vez y vence el ${expiryDay(expiresAt)}.`, "Si no esperabas este mail, podés ignorarlo."]

export function staffInviteMail({ name, link, expiresAt }: LinkMail): Mail {
  return compose(
    "staff",
    "Tu invitación a BataGris",
    `Hola ${firstName(name)}:`,
    ["Te invitaron a probar BataGris, el asistente para consultas médicas. Para activar tu cuenta, elegí una contraseña desde este enlace."],
    "Activar mi cuenta",
    link,
    personal(expiresAt),
  )
}

export function staffResetMail({ name, link, expiresAt }: LinkMail): Mail {
  return compose(
    "staff",
    "Elegí una contraseña nueva para BataGris",
    `Hola ${firstName(name)}:`,
    ["Con este enlace elegís una contraseña nueva para BataGris. Hasta que la cambies, la anterior sigue funcionando."],
    "Elegir contraseña nueva",
    link,
    personal(expiresAt),
  )
}

/** Invitación a un círculo de cuidado. `inviter` null = administración. */
export function careInviteMail({ name, link, expiresAt, inviter }: LinkMail & { inviter: string | null }): Mail {
  const who = inviter ? inviter : "El equipo de Bata Gris"
  return compose(
    "care",
    inviter ? `${inviter} te invitó a Bata Gris` : "Tu invitación a Bata Gris",
    `Hola ${firstName(name)}:`,
    [`${who} te invitó a compartir el cuidado de una persona en Bata Gris. Entrá con este enlace para crear tu cuenta con este mail.`],
    "Aceptar la invitación",
    link,
    personal(expiresAt),
  )
}

/** Invitación al portal sin ficha: la persona carga después a quien cuida (ADR-034). */
export function careAccountInviteMail({ name, link, expiresAt }: LinkMail): Mail {
  return compose(
    "care",
    "Tu invitación a Bata Gris",
    `Hola ${firstName(name)}:`,
    [
      "Te invitaron a probar Bata Gris, el espacio para organizar el cuidado de un familiar: medicación, indicaciones, turnos, gastos y un diario.",
      "Entrá con este enlace para crear tu cuenta con este mail. Después cargás a la persona que cuidás.",
    ],
    "Crear mi cuenta",
    link,
    personal(expiresAt),
  )
}

export function careResetMail({ name, link, expiresAt }: LinkMail): Mail {
  return compose(
    "care",
    "Elegí una contraseña nueva para Bata Gris",
    `Hola ${firstName(name)}:`,
    ["Con este enlace elegís una contraseña nueva para Bata Gris. Hasta que la cambies, la anterior sigue funcionando."],
    "Elegir contraseña nueva",
    link,
    personal(expiresAt),
  )
}

/**
 * Fase B (ADR-036): aviso de una consulta del formulario de la landing a info@labatagris.com. Lleva lo que escribió
 * quien consulta, escapado; el asunto no admite saltos de línea y se acota.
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
  const limpio = nombre.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)
  const subject = `Nueva consulta – ${perfil} – ${limpio}`
  const filas: [string, string][] = [["Perfil", perfil], ["Nombre", nombre], ...campos]
  const text = [
    "Llegó una consulta desde el formulario de labatagris.com.",
    "",
    ...filas.map(([k, v]) => `${k}: ${v}`),
    ...(mensaje ? ["", `Mensaje:\n${mensaje}`] : []),
    "",
    "— La Bata Gris",
  ].join("\n")
  const fila = ([k, v]: [string, string]) =>
    `<tr><th style="text-align:left;vertical-align:top;padding:6px 12px 6px 0;color:#625a7a;font-weight:600">${escape(k)}</th><td style="padding:6px 0;white-space:pre-wrap">${escape(v)}</td></tr>`
  const html = `<!doctype html><html lang="es"><body style="margin:0;padding:24px 12px;background:#f3f0fa;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:#2a2148">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;border-top:4px solid #b794d3;padding:28px 24px">
<p style="margin:0 0 20px;font-weight:700;font-size:18px">La Bata Gris · Nueva consulta</p>
<table style="border-collapse:collapse;width:100%">${filas.map(fila).join("")}</table>
${mensaje ? `<p style="margin:20px 0 6px;font-weight:600">Mensaje</p><p style="margin:0;white-space:pre-wrap">${escape(mensaje)}</p>` : ""}
<p style="margin:24px 0 0;font-size:14px;color:#625a7a">Llegó desde el formulario de labatagris.com.</p>
</div></body></html>`
  return { subject, text, html }
}

