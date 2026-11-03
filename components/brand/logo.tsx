import { cn } from "@/lib/utils"

/**
 * Logo de La Bata Gris (CU-13): la figura sobre su baldosa violeta noche. Sobre fondos claros va siempre dentro de
 * la baldosa, así no depende de un PNG transparente. Decorativo: el nombre se escribe al lado.
 */
export function LogoTile({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn("inline-block shrink-0 overflow-hidden rounded-control bg-[#1a0c2a]", className)}
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- Ícono local fijo, sin optimización remota. */}
      <img src="/brand/icon-192.png" alt="" width={size} height={size} className="block h-full w-full" />
    </span>
  )
}
