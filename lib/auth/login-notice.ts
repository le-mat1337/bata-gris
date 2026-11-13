// Avisos del ingreso que llegan por la dirección (/login?error=… y ?message=…) como códigos, nunca como texto
// (ADR-042). La página de ingreso traduce solo estos códigos con «auth.login.notices» e ignora cualquier otro valor:
// así nadie puede escribir un texto propio en la pantalla con un enlace armado.
export const LOGIN_ERRORS = {
  google_open: "googleOpen",
  not_invited: "notInvited",
  google_failed: "googleFailed",
  device: "device",
  confirm_failed: "confirmFailed",
} as const
export const LOGIN_MESSAGES = { account_created: "accountCreated", password_updated: "passwordUpdated" } as const

export type LoginErrorCode = keyof typeof LOGIN_ERRORS
export type LoginMessageCode = keyof typeof LOGIN_MESSAGES
type NoticeKey = (typeof LOGIN_ERRORS)[LoginErrorCode] | (typeof LOGIN_MESSAGES)[LoginMessageCode]

const pick = <T extends Record<string, NoticeKey>>(map: T, value: unknown): NoticeKey | null =>
  typeof value === "string" && Object.hasOwn(map, value) ? map[value] : null

/** Clave de «auth.login.notices» para un código de la dirección, o null si no es uno conocido. */
export const loginErrorKey = (value: unknown) => pick(LOGIN_ERRORS, value)
export const loginMessageKey = (value: unknown) => pick(LOGIN_MESSAGES, value)
