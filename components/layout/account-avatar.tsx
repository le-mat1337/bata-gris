import { cn } from "@/lib/utils"

// Iniciales sin el tratamiento ("Dra. Paula Ficticia" → "PF"); con un email usa la parte local.
export function initialsOf(name: string) {
  const words = name
    .split("@")[0]
    .replace(/^(dra?|lic|lcda?)\.?\s+/i, "")
    .split(/[\s._-]+/)
    .filter(Boolean)
  const first = words[0]?.[0] ?? ""
  const last = words.length > 1 ? words[words.length - 1][0] : ""
  return (first + last).toUpperCase() || "?"
}

export function AccountAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-soft text-meta font-bold text-brand-ink",
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  )
}
