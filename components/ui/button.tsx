import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { uiTones } from "@/lib/ui-tones"

const buttonVariants = cva(
  "ui-button inline-flex items-center justify-center gap-2 whitespace-normal text-center rounded-md text-sm font-semibold ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "button-solid",
        destructive: "button-destructive",
        outline: "button-outline border",
        secondary: "button-soft",
        ghost: "button-ghost",
        link: "button-link underline-offset-4 hover:underline",
      },
      tone: uiTones,
      size: {
        default: "min-h-11 px-4 py-2",
        sm: "min-h-11 rounded-md px-3 lg:min-h-9",
        lg: "min-h-12 rounded-md px-8",
        icon: "h-11 w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      tone: "brand",
      size: "default",
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, tone, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    const resolvedTone = tone ?? (!variant || variant === "default" || variant === "link" ? "brand" : "neutral")
    return <Comp className={cn(buttonVariants({ variant, tone: resolvedTone, size, className }))} ref={ref} {...props} />
  },
)
Button.displayName = "Button"

export { Button, buttonVariants }
