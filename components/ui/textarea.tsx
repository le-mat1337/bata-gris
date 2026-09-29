"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { autoResize?: boolean }

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, autoResize = false, onInput, ...props }, ref) => {
  const element = React.useRef<HTMLTextAreaElement>(null)
  React.useImperativeHandle(ref, () => element.current!, [])
  const resize = React.useCallback(() => {
    const node = element.current
    if (!autoResize || !node || !node.clientWidth) return
    node.style.height = "auto"
    const style = getComputedStyle(node)
    node.style.height = `${node.scrollHeight + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth)}px`
  }, [autoResize])
  React.useLayoutEffect(() => { resize() }, [resize, props.value, props.defaultValue, props.rows])
  React.useLayoutEffect(() => {
    const node = element.current
    if (!autoResize || !node) return
    let width = -1
    const observer = new ResizeObserver(() => {
      if (node.clientWidth !== width) { width = node.clientWidth; resize() }
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [autoResize, resize])
  return (
    <textarea
      className={cn(
        "flex min-h-[80px] w-full rounded-md border border-input bg-card text-foreground px-3 py-2 text-base leading-relaxed ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
        className,
        autoResize && "min-h-0 resize-none overflow-hidden",
      )}
      ref={element}
      {...props}
      onInput={event => { resize(); onInput?.(event) }}
    />
  )
})
Textarea.displayName = "Textarea"

export { Textarea }
