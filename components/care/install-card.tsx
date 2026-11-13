"use client"

import { useTranslations } from "next-intl"
import { InstallButton, useInstall } from "@/components/brand/install"
import { LogoTile } from "@/components/brand/logo"
import { Card } from "./sections/ui"

const NOMBRE = "Bata Gris"
const HINT_ID = "instalar-inicio"

/** «Mi perfil» (CU-13): cómo llevar Bata Gris en el celular. Se oculta si ya está instalada o no hay forma de instalar. */
export function InstallProfileCard() {
  const t = useTranslations("careShell.install")
  const { mode } = useInstall()
  if (mode === "none") return null
  return (
    <section aria-labelledby="instalar" className="cuidado-card space-y-3 p-5 lg:p-7">
      <div className="flex items-center gap-3">
        <LogoTile size={44} />
        <h2 id="instalar" className="cuidado-title text-[1.1875rem]">
          {t("profileTitle")}
        </h2>
      </div>
      <p className="text-care-muted">{t("profileBody", { name: NOMBRE })}</p>
      <InstallButton name={NOMBRE} className="cuidado-btn" dialogClassName="cuidado-dialog" avisos />
    </section>
  )
}

/** Inicio del cuidado: solo cuando el navegador ya ofrece instalar con un toque. */
export function InstallHomeHint() {
  const t = useTranslations("careShell.install")
  const { mode } = useInstall()
  if (mode !== "native") return null
  return (
    <Card label={HINT_ID}>
      <div className="flex flex-wrap items-center gap-3">
        <LogoTile size={44} />
        <p id={HINT_ID} className="min-w-0 flex-1 font-medium">
          {t("homeHint", { name: NOMBRE })}
        </p>
        <InstallButton name={NOMBRE} className="cuidado-btn" dialogClassName="cuidado-dialog" avisos />
      </div>
    </Card>
  )
}
