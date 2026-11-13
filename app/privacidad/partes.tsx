import type React from "react"

// Piezas compartidas de la política de privacidad en los dos idiomas (politica.es.tsx, politica.en.tsx).
export const CONTACT = "info@labatagris.com"

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-body font-semibold text-ink">{title}</h2>
      {children}
    </section>
  )
}

export function ContactLink() {
  return (
    <a href={`mailto:${CONTACT}`} className="font-semibold text-brand-ink underline underline-offset-4">
      {CONTACT}
    </a>
  )
}
