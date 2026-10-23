import { type ClassValue, clsx } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// La escala tipográfica propia (rework L0) es tamaño de letra, no color: sin esto, «text-brand-ink» borraba «text-body-sm».
const twMerge = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: ["title", "title-sm", "section", "block", "body", "body-sm", "meta"] }] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
