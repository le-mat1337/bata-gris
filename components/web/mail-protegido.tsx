"use client"

import { useSyncExternalStore } from "react"

// Brief web: el mail del pie es un «link protegido contra bots». El HTML del servidor no trae la dirección:
// aparece al hidratar y el correo se abre recién con el clic, sin un enlace de correo en el DOM.
const sinCambios = () => () => {}
const direccion = () => ["info", "labatagris.com"].join("@")

export function MailProtegido() {
  const mail = useSyncExternalStore(sinCambios, direccion, () => null)
  if (!mail) return <span className="web-mail">nuestro mail</span>
  return (
    <a
      href="#demo"
      className="web-mail"
      onClick={(e) => {
        e.preventDefault()
        window.location.href = "mailto:" + mail
      }}
    >
      {mail}
    </a>
  )
}
