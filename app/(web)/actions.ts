"use server"

import { headers } from "next/headers"
import { getLocale, getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { sendMail } from "@/lib/mail/send"
import { webConsultaMail } from "@/lib/mail/templates"
import { contenidoDe } from "@/lib/web/contenido"
import { PERFILES, esBot, leerConsulta, type CampoNombre, type ErrorConsulta } from "@/lib/web/consulta"
import { ipHash } from "@/lib/web/ip"

export type EstadoConsulta = { ok: boolean; errores?: Record<string, string>; aviso?: string; valores?: Record<string, string> }

// React 19 vacía el formulario al terminar la acción: lo escrito vuelve con la respuesta para que nadie lo pierda.
// No se registra en logs.
const valoresDe = (form: FormData) => {
  const v: Record<string, string> = {}
  for (const [k, x] of form.entries()) if (typeof x === "string" && !["sitio", "t", "perfil"].includes(k) && !k.startsWith("$")) v[k] = x.slice(0, 1000)
  return v
}

// Errores por campo en el idioma del pedido (ADR-042): «Completá «Nombre».» nombra el campo con su rótulo traducido.
async function traducirErrores(errores: Record<string, ErrorConsulta>) {
  const t = await getTranslations("web.form")
  return Object.fromEntries(
    Object.entries(errores).map(([campo, codigo]) => [
      campo,
      codigo === "required" ? t("errors.required", { field: t(`fields.${campo as CampoNombre}`) }) : t(`errors.${codigo}`),
    ]),
  )
}

/**
 * Formulario «Soy…» de la landing (fase B, ADR-036). Guarda la consulta con la RPC anónima (topes y retención en la
 * base) y avisa a info@labatagris.com con respuesta a quien consultó. Un bot recibe el mismo «¡Gracias!» sin guardar
 * nada. Los logs llevan solo el perfil y el estado: nunca nombres ni contactos. Los avisos y errores siguen el idioma
 * del pedido; lo guardado y el aviso a info@ quedan en español (rótulos de PERFILES).
 */
export async function enviarConsulta(_previo: EstadoConsulta, form: FormData): Promise<EstadoConsulta> {
  if (esBot(form, Date.now())) return { ok: true }
  const { FORMULARIO } = contenidoDe(await getLocale())
  const lectura = leerConsulta(form)
  if (!lectura.ok) return { ok: false, errores: await traducirErrores(lectura.errores), aviso: FORMULARIO.revisar, valores: valoresDe(form) }
  const c = lectura.consulta
  try {
    const client = await createClient()
    const { data, error } = await client.rpc("web_consulta_crear", {
      p_perfil: c.perfil,
      p_nombre: c.nombre,
      p_contacto: c.contacto,
      p_datos: c.datos,
      p_mensaje: c.mensaje,
      p_ip_hash: ipHash(await headers()),
    })
    const status = error ? "rpc" : (data as { status?: number } | null)?.status
    if (status === 429) return { ok: false, aviso: FORMULARIO.tope, valores: valoresDe(form) }
    if (status !== 200) {
      console.error("[web] consulta no guardada", { perfil: c.perfil, status })
      return { ok: false, aviso: FORMULARIO.error, valores: valoresDe(form) }
    }
  } catch {
    // i18n-ignore: estado del registro técnico, no se muestra
    console.error("[web] consulta no guardada", { perfil: c.perfil, status: "excepción" })
    return { ok: false, aviso: FORMULARIO.error, valores: valoresDe(form) }
  }
  // Si el mail falla, la consulta igual queda en administración.
  const mail = await sendMail(
    process.env.WEB_CONSULTA_TO || "info@labatagris.com",
    webConsultaMail({ perfil: PERFILES[c.perfil].asunto, nombre: c.nombre, campos: Object.entries(c.datos), mensaje: c.mensaje }),
    c.replyTo ? { replyTo: c.replyTo } : {},
  )
  if (!mail.ok) console.error("[web] aviso por mail no enviado", { perfil: c.perfil, reason: mail.reason })
  return { ok: true }
}
