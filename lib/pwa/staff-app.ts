import type { Metadata, Viewport } from "next"
import type { AppLocale } from "@/lib/i18n/config"
import { manifestFor } from "./manifests"

// Lado médico instalable (CU-13): manifest con id fijo /medico. Lo usan las capas que montan el AppShell:
// app/(protected)/layout.tsx y app/profile/page.tsx, que vive afuera para el primer ingreso sin matrícula.
export const staffAppMetadataFor = (locale: AppLocale): Metadata => ({ ...staffAppMetadata, manifest: manifestFor("medico", locale) })
export const staffAppMetadata: Metadata = {
  manifest: "/medico.webmanifest",
  appleWebApp: { capable: true, title: "BataGris", statusBarStyle: "default" },
  robots: { index: false, follow: false },
}
export const staffAppViewport: Viewport = { themeColor: "#ffffff" }
