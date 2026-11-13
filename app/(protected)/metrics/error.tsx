"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"

export default function MetricsError({ reset }: { reset: () => void }) {
  const t = useTranslations("metrics")
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6" role="alert">
      <h1 className="text-2xl font-semibold">{t("errorPage.title")}</h1>
      <p>{t("errorPage.body")}</p>
      <Button onClick={reset}>{t("retry")}</Button>
    </div>
  )
}
