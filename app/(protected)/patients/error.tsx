"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"

export default function PatientsError({ reset }: { reset: () => void }) {
  const t = useTranslations("patients")
  return (
    <div className="mx-auto max-w-reading space-y-4 px-4 py-6 sm:px-6 lg:py-8" role="alert">
      <h1 className="text-title-sm sm:text-title">{t("errorPage.title")}</h1>
      <p className="text-body text-ink-muted">{t("errorPage.description")}</p>
      <Button onClick={reset}>{t("shared.retry")}</Button>
    </div>
  )
}
