/* eslint-disable @next/next/no-img-element -- Imágenes locales fijas, ya optimizadas en WebP con respaldo PNG. */
// Logo y mascota de la landing (fase B): WebP con respaldo PNG, generados por scripts/brand/make-icons.mjs.

export function LogoGrande({ className, alt }: { className?: string; alt: string }) {
  return (
    <picture>
      <source srcSet="/brand/logo-hero.webp" type="image/webp" />
      <img src="/brand/logo-hero.png" alt={alt} width={600} height={600} className={className} />
    </picture>
  )
}

export function Figura({ size, className, alt = "" }: { size: number; className?: string; alt?: string }) {
  return <img src="/brand/icon-192.png" alt={alt} width={size} height={size} className={className} />
}

/** La mascota va solo en Familias, en el «¡Gracias!» y en el botón fijo del celular (brief web). */
export function MascotaWeb({ className, alt = "" }: { className?: string; alt?: string }) {
  return (
    <picture>
      <source srcSet="/brand/mascota.webp" type="image/webp" />
      <img src="/care/brand/mascota.png" alt={alt} width={219} height={320} className={className} />
    </picture>
  )
}
