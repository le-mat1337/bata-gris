import { z } from "zod"

// Supabase Auth hashes with bcrypt, which only accepts up to 72 bytes of UTF-8.
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_BYTES = 72
export const PASSWORD_RULE = `Usá de ${PASSWORD_MIN_LENGTH} a ${PASSWORD_MAX_BYTES} caracteres. Los acentos, la ñ y los emojis ocupan más espacio.`

export const passwordBytes = (value: string) => new TextEncoder().encode(value).length

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, PASSWORD_RULE)
  .refine((value) => passwordBytes(value) <= PASSWORD_MAX_BYTES, PASSWORD_RULE)
