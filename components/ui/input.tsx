import * as React from "react"
import { useLocale } from "next-intl"

import { cn } from "@/lib/utils"

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    const locale = useLocale()
    return (
      <input
        type={type}
        // Native date presentation remains controlled by browser regional settings.
        lang={type === "date" ? locale : undefined}
        className={cn(
          "flex min-h-11 w-full rounded-md border border-input bg-card text-foreground px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        ref={ref}
        {...props}
      />
    )
  },
)
Input.displayName = "Input"

export { Input }
