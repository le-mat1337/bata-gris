"use client"
import { useState } from "react"
import { Copy, Mail, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { expiryDay, firstName } from "@/lib/mail/templates"

/**
 * Enlace de un solo uso listo para mandar: copiar, WhatsApp (sin número: elige el chat quien
 * comparte) o el cliente de mail del equipo con destinatario, asunto y texto. Mismo patrón que
 * las invitaciones del portal de cuidado (components/care/sections/invite-family.tsx).
 */
export function ShareLink({
  id,
  kind,
  link,
  name,
  email,
  expiresAt,
}: {
  id: string
  kind: "invite" | "reset" | "care-invite"
  link: string
  name: string
  email: string
  expiresAt?: string
}) {
  const [copied, setCopied] = useState("")
  const until = expiresAt ? ` Vence el ${expiryDay(expiresAt)}.` : ""
  const subject = { invite: "Tu invitación a BataGris", reset: "Elegí una contraseña nueva para BataGris", "care-invite": "Tu invitación a Bata Gris" }[kind]
  const intro = {
    invite: "te invito a probar BataGris. Activá tu cuenta con este enlace",
    reset: "con este enlace elegís una contraseña nueva para BataGris",
    "care-invite": "te invito a probar Bata Gris para organizar el cuidado de tu familia. Creá tu cuenta con este enlace",
  }[kind]
  const message = `Hola ${firstName(name)}, ${intro} (es personal, de un solo uso):\n${link}\n${until.trim()}`
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-body-sm font-semibold">
          {kind === "reset" ? "Enlace de recuperación" : "Enlace de invitación"}
        </label>
        <Input id={id} readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 font-mono text-body-sm" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link)
              setCopied("Enlace copiado.")
            } catch {
              setCopied("Seleccioná y copiá el enlace del campo.")
            }
          }}
        >
          <Copy aria-hidden="true" />
          Copiar
        </Button>
        <Button asChild variant="outline">
          <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer noopener">
            <MessageCircle aria-hidden="true" />
            WhatsApp
          </a>
        </Button>
        <Button asChild variant="outline">
          <a href={`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`}>
            <Mail aria-hidden="true" />
            Mail
          </a>
        </Button>
      </div>
      <p role="status" className="text-body-sm text-ink-muted">
        {copied}
      </p>
    </div>
  )
}
