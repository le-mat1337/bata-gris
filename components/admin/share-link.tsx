"use client"
import { useState } from "react"
import { Copy, Mail, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

/** «16 de noviembre» en la zona del hospital, para el mensaje que se comparte. */
function dayOf(iso: string) {
  return new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Tucuman", day: "numeric", month: "long" }).format(new Date(iso))
}

const firstName = (name: string) => name.replace(/^(Dr|Dra)\.?\s+/i, "").trim().split(/\s+/)[0] ?? name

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
  kind: "invite" | "reset"
  link: string
  name: string
  email: string
  expiresAt?: string
}) {
  const [copied, setCopied] = useState("")
  const until = expiresAt ? ` Vence el ${dayOf(expiresAt)}.` : ""
  const subject = kind === "invite" ? "Tu invitación a BataGris" : "Elegí una contraseña nueva para BataGris"
  const message =
    kind === "invite"
      ? `Hola ${firstName(name)}, te invito a probar BataGris. Activá tu cuenta con este enlace (es personal, de un solo uso):\n${link}\n${until.trim()}`
      : `Hola ${firstName(name)}, con este enlace elegís una contraseña nueva para BataGris (es personal, de un solo uso):\n${link}\n${until.trim()}`
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-body-sm font-semibold">
          {kind === "invite" ? "Enlace de invitación" : "Enlace de recuperación"}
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
