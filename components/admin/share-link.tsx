"use client"
import { useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { Copy, Mail, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { expiryDay, firstName } from "@/lib/mail/format"

/**
 * Enlace de un solo uso listo para mandar: copiar, WhatsApp (sin número: elige el chat quien
 * comparte) o el cliente de mail del equipo con destinatario, asunto y texto. Mismo patrón que
 * las invitaciones del portal de cuidado (components/care/sections/invite-family.tsx).
 * El mensaje y la fecha salen en el idioma de quien comparte. `lib/mail/format` no carga mensajes: así este
 * componente cliente no arrastra el catálogo de los correos.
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
  const t = useTranslations("admin")
  const [copied, setCopied] = useState("")
  const variant = kind === "care-invite" ? "careInvite" : kind
  const locale = useLocale()
  const until = expiresAt ? t("share.expires", { day: expiryDay(expiresAt, locale) }) : ""
  const subject = t(`share.subjects.${variant}`)
  const message = t(`share.messages.${variant}`, { name: firstName(name), link, expires: until })
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-body-sm font-semibold">
          {kind === "reset" ? t("share.resetLink") : t("share.inviteLink")}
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
              setCopied(t("common.linkCopied"))
            } catch {
              setCopied(t("common.copyManually"))
            }
          }}
        >
          <Copy aria-hidden="true" />
          {t("share.copy")}
        </Button>
        <Button asChild variant="outline">
          <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer noopener">
            <MessageCircle aria-hidden="true" />
            {"WhatsApp"}
          </a>
        </Button>
        <Button asChild variant="outline">
          <a href={`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`}>
            <Mail aria-hidden="true" />
            {t("share.mail")}
          </a>
        </Button>
      </div>
      <p role="status" className="text-body-sm text-ink-muted">
        {copied}
      </p>
    </div>
  )
}
