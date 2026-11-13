import { getTranslations } from "next-intl/server"
import type { MessageKeys, NestedKeyOf } from "use-intl/core"
import type { Messages } from "@/messages"

// Clave completa «espacio.ruta.clave» de cualquier mensaje: así lib/ puede lanzar errores sin conocer el idioma
// y se traducen en el borde (careFailure, apiError), donde el proxy ya resolvió el idioma del pedido (ADR-042).
export type MessageKey = MessageKeys<Messages, NestedKeyOf<Messages>>
export type MessageValues = Record<string, string | number | Date>

const KEY = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_]+)+$/
// Durante la migración conviven claves y textos heredados en español: un texto que no parece clave se devuelve igual.
export const isMessageKey = (value: string) => KEY.test(value)

export async function translateMessage(message: string, values?: MessageValues) {
  if (!isMessageKey(message)) return message
  const t = await getTranslations()
  return t(message as MessageKey, values as never)
}
