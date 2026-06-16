import { createHash, randomBytes } from "node:crypto"

/**
 * Tokens de invitación de médico.
 *
 * Funciones puras (sin estado, sin secretos), aisladas a propósito para poder
 * testearlas: el hashing tiene que ser determinístico y la generación tiene que
 * producir tokens URL-safe de suficiente entropía.
 *
 * Regla de oro: el token CRUDO solo vive en el invite link que ve el admin una
 * única vez; en la base se guarda EXCLUSIVAMENTE su SHA-256 (`token_hash`).
 */

/** Token crudo URL-safe de 256 bits de entropía. Va en el link /invite/<token>. */
export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url")
}

/** SHA-256 (hex) del token crudo. Es lo único que se persiste/compara en DB. */
export function hashInviteToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex")
}
