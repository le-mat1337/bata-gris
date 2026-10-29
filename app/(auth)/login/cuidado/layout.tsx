import type { ReactNode } from "react"
import type { Viewport } from "next"
import "@/components/care/care.css"
import "@/components/care/proto.css"
export const metadata = {
  title: { default: "Bata Gris", template: "%s · Bata Gris" },
  description: "La app que cuida al que cuida.",
  manifest: "/care.webmanifest",
  icons: { icon: [{ url: "/care/brand/favicon.png", type: "image/png" }], apple: "/care/brand/apple-touch-icon.png" },
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F5F4FB" }
export default function CarePublicLayout({ children }: { children: ReactNode }) {
  return children
}
