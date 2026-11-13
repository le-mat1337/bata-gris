import { z } from "zod"

// Supabase Auth hashes with bcrypt, which only accepts up to 72 bytes of UTF-8.
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_BYTES = 72
// Clave del mensaje (ADR-042): se traduce donde se muestra, con los límites como valores.
export const PASSWORD_RULE = "auth.validation.passwordRule"
export const PASSWORD_RULE_VALUES = { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_BYTES }

export const passwordBytes = (value: string) => new TextEncoder().encode(value).length

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, PASSWORD_RULE)
  .refine((value) => passwordBytes(value) <= PASSWORD_MAX_BYTES, PASSWORD_RULE)
