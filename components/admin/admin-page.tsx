import type { ReactNode } from "react"
import { AlertTriangle } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { AdminFrame } from "@/components/layout/admin-frame"
import { getPartialReviewCleanupHealth } from "@/lib/admin/partial-review-cleanup"
import { AdminTabs, type AdminSection } from "./admin-tabs"

/** Marco de Administración (rework L4): título, aviso de limpieza solo cuando hay un problema y secciones con pestañas.
 *  Cada página llama a requireAdmin() antes de renderizarlo. */
export async function AdminPage({ section, children }: { section: AdminSection; children: ReactNode }) {
  const [cleanup, t] = await Promise.all([getPartialReviewCleanupHealth(), getTranslations("admin")])
  return (
    <AdminFrame>
      <main id="contenido" className="mx-auto max-w-page space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div className="space-y-1">
          <h1 className="text-title-sm sm:text-title">{t("page.title")}</h1>
          <p className="text-body text-ink-muted">{t("page.description")}</p>
        </div>
        {!cleanup.healthy && (
          <div role="alert" className="flex items-start gap-3 rounded-card border border-caution-border bg-caution-soft p-4 text-body-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-caution-ink" aria-hidden="true" />
            <p>
              <strong>{t("page.cleanupTitle")}</strong> {t(`cleanup.${cleanup.code}`)}
            </p>
          </div>
        )}
        <AdminTabs section={section} />
        {children}
      </main>
    </AdminFrame>
  )
}
