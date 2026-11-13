// Formulario «Soy…» de la landing (fase B, ADR-036): campos del brief por perfil, obligatorios mínimos y lectura del
// FormData. Lo usan el formulario (cliente) y la server action; sin dependencias de servidor.
// Idiomas (ADR-042): la pantalla muestra los rótulos con messages/<idioma>/web.json («web.form»). `label` es el rótulo
// en español: con él se guarda cada dato (web_consultas.datos) y se arma el aviso interno a info@, en cualquier idioma.
import es from "@/messages/es-AR/web.json"

export type Perfil = "profesional" | "familiar" | "empresa"
export type CampoNombre = keyof typeof es.form.fields
export type Campo = {
  name: CampoNombre
  label: string
  tipo?: "text" | "email" | "tel" | "number"
  autocomplete?: string
  obligatorio?: boolean
  /** Muestra la ayuda «No incluyas datos de salud…» (FORMULARIO.sinSalud) debajo del campo. */
  ayuda?: boolean
}
/** Qué falló en un campo: la server action lo traduce con «web.form.errors.<código>». */
export type ErrorConsulta = "profile" | "required" | "tooLong" | "email" | "contact" | "phone" | "messageTooLong" | "robot"

const campo = (name: CampoNombre, extra: Omit<Campo, "name" | "label"> = {}): Campo => ({ name, label: es.form.fields[name], ...extra })

export const PERFILES: Record<Perfil, { asunto: "Profesional" | "Familiar" | "Empresa"; campos: Campo[] }> = {
  profesional: {
    asunto: "Profesional",
    campos: [
      campo("nombre", { autocomplete: "name", obligatorio: true }),
      campo("especialidad"),
      campo("institucion", { autocomplete: "organization" }),
      campo("pais", { autocomplete: "country-name" }),
      campo("mail", { tipo: "email", autocomplete: "email", obligatorio: true }),
      campo("whatsapp", { tipo: "tel", autocomplete: "tel" }),
    ],
  },
  familiar: {
    asunto: "Familiar",
    campos: [
      campo("nombre", { autocomplete: "name", obligatorio: true }),
      campo("aQuien", { ayuda: true }),
      campo("pais", { autocomplete: "country-name" }),
      campo("contacto", { autocomplete: "email", obligatorio: true }),
      campo("horario"),
    ],
  },
  empresa: {
    asunto: "Empresa",
    campos: [
      campo("empresa", { autocomplete: "organization", obligatorio: true }),
      campo("pais", { autocomplete: "country-name" }),
      campo("colaboradores", { tipo: "number" }),
      campo("nombre", { autocomplete: "name", obligatorio: true }),
      campo("cargo", { autocomplete: "organization-title" }),
      campo("mail", { tipo: "email", autocomplete: "email", obligatorio: true }),
      campo("whatsapp", { tipo: "tel", autocomplete: "tel" }),
    ],
  },
}

export type Consulta = {
  perfil: Perfil
  nombre: string
  contacto: string
  replyTo: string | null
  datos: Record<string, string>
  mensaje: string | null
}
export type Lectura = { ok: true; consulta: Consulta } | { ok: false; errores: Record<string, ErrorConsulta> }

const MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const esMail = (v: string) => v.length <= 200 && MAIL.test(v)
const esTelefono = (v: string) => /^[+\d\s().-]+$/.test(v) && v.replace(/\D/g, "").length >= 6
const texto = (form: FormData, name: string) => String(form.get(name) ?? "").trim()

/** Valida lo que mandó el formulario. Los errores van por campo (nombre del campo → código), sin texto. */
export function leerConsulta(form: FormData): Lectura {
  const perfil = texto(form, "perfil") as Perfil
  const errores: Record<string, ErrorConsulta> = {}
  if (!(perfil in PERFILES)) return { ok: false, errores: { perfil: "profile" } }
  const valores: Record<string, string> = {}
  for (const c of PERFILES[perfil].campos) {
    const v = texto(form, c.name)
    if (c.obligatorio && !v) errores[c.name] = "required"
    else if (v.length > (c.name === "nombre" || c.name === "empresa" ? 120 : 200)) errores[c.name] = "tooLong"
    else if (v && c.tipo === "email" && !esMail(v)) errores[c.name] = "email"
    else if (v && c.name === "contacto" && !esMail(v) && !esTelefono(v)) errores[c.name] = "contact"
    else if (v && c.tipo === "tel" && !esTelefono(v)) errores[c.name] = "phone"
    valores[c.name] = v
  }
  const mensaje = texto(form, "mensaje")
  if (mensaje.length > 1000) errores.mensaje = "messageTooLong"
  if (form.get("robot") !== "on") errores.robot = "robot"
  if (Object.keys(errores).length) return { ok: false, errores }

  const contacto = perfil === "familiar" ? valores.contacto : valores.mail
  const datos: Record<string, string> = {}
  for (const c of PERFILES[perfil].campos) if (c.name !== "nombre" && valores[c.name]) datos[c.label] = valores[c.name]
  return {
    ok: true,
    consulta: { perfil, nombre: valores.nombre, contacto, replyTo: esMail(contacto) ? contacto : null, datos, mensaje: mensaje || null },
  }
}

/** Campo trampa lleno o enviado antes de 3 s desde que se mostró. Sin JavaScript no hay marca: no cuenta como bot. */
export function esBot(form: FormData, ahora: number): boolean {
  if (texto(form, "sitio")) return true
  const t = Number(texto(form, "t"))
  return Number.isFinite(t) && t > 0 && ahora - t < 3000
}
