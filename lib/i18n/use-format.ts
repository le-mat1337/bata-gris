"use client"
import { useMemo } from "react"
import { useLocale } from "next-intl"
import * as format from "./format"

// Los helpers de lib/i18n/format.ts atados al idioma de la pantalla.
export function useFormat() {
  const locale = useLocale()
  return useMemo(
    () => ({
      locale,
      dateTime: (value: Parameters<typeof format.formatDateTime>[1], options?: Intl.DateTimeFormatOptions) =>
        format.formatDateTime(locale, value, options),
      day: (day: string | null | undefined) => format.formatDay(locale, day),
      number: (value: number, options?: Intl.NumberFormatOptions) => format.formatNumber(locale, value, options),
      list: (items: string[], type?: Intl.ListFormatType) => format.formatList(locale, items, type),
      weekdays: (width?: "long" | "short" | "narrow") => format.weekdayNames(locale, width),
      months: (width?: "long" | "short") => format.monthNames(locale, width),
      collator: () => format.collator(locale),
      capitalize: (text: string) => format.capitalize(locale, text),
    }),
    [locale],
  )
}
