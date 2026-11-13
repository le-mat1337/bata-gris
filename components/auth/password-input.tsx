"use client"

import { forwardRef, useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"

/** Contraseña con botón para mostrarla (objetivo de 44 px con nombre accesible). */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<React.ComponentProps<"input">, "type">>(
  function PasswordInput({ className, ...props }, ref) {
    const t = useTranslations("auth.password")
    const [visible, setVisible] = useState(false)
    return (
      <div className="relative">
        <input ref={ref} type={visible ? "text" : "password"} className={cn("field-input pr-12", className)} {...props} />
        <button
          type="button"
          aria-label={t("show")}
          aria-pressed={visible}
          aria-controls={props.id}
          onClick={() => setVisible((v) => !v)}
          className="absolute right-1 top-1/2 inline-grid h-11 w-11 -translate-y-1/2 place-items-center rounded-control text-ink-muted hover:bg-surface-muted hover:text-ink"
        >
          {visible ? <EyeOff className="size-[1.125rem]" aria-hidden="true" /> : <Eye className="size-[1.125rem]" aria-hidden="true" />}
        </button>
      </div>
    )
  },
)
