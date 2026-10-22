/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears state between care and work. */
import Link from "next/link"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { UITone } from "@/lib/ui-tones"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requireAdmin } from "@/lib/admin/auth"
import { getPartialReviewCleanupHealth } from "@/lib/admin/partial-review-cleanup"
import { listDoctors, listInvitations, listPasswordResets } from "@/lib/admin/queries"
import { getAdminDoctorUsageRows, summarizeUsageOverview } from "@/lib/admin/usage-analytics"
import { normalizeUsageRange, rangeToFilters, usageRangeLabel } from "@/lib/admin/usage-range"
import type { InvitationRow } from "@/lib/admin/invitations"
import type { PasswordResetAdminRow } from "@/lib/admin/queries"
import { InviteDoctorForm } from "./invite-doctor-form"
import { UsageRangeFilter } from "./usage-range-filter"
import { AdminUsageOverviewCards } from "@/components/admin/admin-usage-overview"
import { AdminDoctorUsageTable } from "@/components/admin/admin-doctor-usage-table"
import { revokeInvitationAction, revokePasswordResetAction } from "./actions"
import { DoctorAccountActions } from "./doctor-account-actions"
import { APP_NAME } from "@/lib/brand"
import { AdminFrame } from "@/components/layout/admin-frame"

/**
 * Panel admin. Requiere sesión + admin (requireAdmin → notFound si no, para no
 * revelar que /admin existe). No muestra datos clínicos: solo invitaciones y la
 * identidad de los médicos. El alta de cuentas ocurre en /invite/<token>.
 */

// Siempre dinámico: depende de la sesión y de datos que cambian al invitar/revocar.
export const dynamic = "force-dynamic"

type DisplayStatus = "pending" | "accepted" | "revoked" | "expired"

function displayStatus(inv: InvitationRow): DisplayStatus {
  if (inv.status === "pending" && new Date(inv.expires_at).getTime() <= Date.now()) {
    return "expired"
  }
  return inv.status
}

const STATUS_LABEL: Record<DisplayStatus, string> = {
  pending: "Pendiente",
  accepted: "Aceptada",
  revoked: "Revocada",
  expired: "Vencida",
}

const STATUS_TONE: Record<DisplayStatus, UITone> = {
  pending: "warning",
  accepted: "success",
  revoked: "danger",
  expired: "neutral",
}

type ResetDisplayStatus = "pending" | "used" | "revoked" | "expired"

function displayResetStatus(reset: PasswordResetAdminRow): ResetDisplayStatus {
  if (reset.status === "pending" && new Date(reset.expires_at).getTime() <= Date.now()) {
    return "expired"
  }
  return reset.status
}

const RESET_STATUS_LABEL: Record<ResetDisplayStatus, string> = {
  pending: "Pendiente",
  used: "Usado",
  revoked: "Revocado",
  expired: "Vencido",
}

const RESET_STATUS_TONE: Record<ResetDisplayStatus, UITone> = {
  pending: "warning",
  used: "success",
  revoked: "danger",
  expired: "neutral",
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>
}) {
  await requireAdmin()
  const hospitals = await createAdminClient().from("hospitals").select("id,name").eq("active",true).order("name")

  // Rango de fecha del panel de uso (normalizado: inválido → default 30d).
  const { range: rangeParam } = await searchParams
  const range = normalizeUsageRange(rangeParam)

  const [invitations, doctors, usageRows, passwordResets] = await Promise.all([
    listInvitations(),
    listDoctors(),
    getAdminDoctorUsageRows(rangeToFilters(range)),
    listPasswordResets(),
  ])
  const usageOverview = summarizeUsageOverview(usageRows)
  const cleanup = await getPartialReviewCleanupHealth()
  const careProfile = await (await createClient()).from("care_profiles").select("user_id").maybeSingle()

  return (
    <AdminFrame>
    <main id="contenido" className="tone-account min-h-screen bg-background">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-8">
        <header className="page-banner tone-account space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Administración de {APP_NAME}
          </h1>
          <p className="banner-description text-sm">
            Alta de médicos y secretarias por invitación. El registro público está deshabilitado.
          </p>
        </header>

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline"><Link href="/admin/hospitals">Hospitales y personal</Link></Button>
        <Button asChild variant="outline"><Link href="/admin/cuidado">Accesos de cuidado</Link></Button>
        {careProfile.data && <Button asChild variant="outline"><a href="/cuidado">Mi cuidado</a></Button>}
      </div>
      <Card className="account-card">
        <CardHeader><CardTitle>Limpieza de revisiones pendientes</CardTitle></CardHeader>
        <CardContent>
          <p role={cleanup.healthy ? "status" : "alert"} className={cleanup.healthy ? "text-emerald-700" : "text-amber-800"}>
            {cleanup.message}
          </p>
        </CardContent>
      </Card>
      <Card className="account-card">
        <CardHeader>
          <CardTitle>Invitar personal</CardTitle>
          <CardDescription>
            Generá un enlace de un solo uso y pasáselo al médico. El enlace se muestra una sola vez.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InviteDoctorForm hospitals={hospitals.data ?? []} />
        </CardContent>
      </Card>

      <Card className="account-card">
        <CardHeader>
          <CardTitle>Invitaciones</CardTitle>
          <CardDescription>{invitations.length} invitación(es).</CardDescription>
        </CardHeader>
        <CardContent>
          {invitations.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay invitaciones.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Matrícula</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Expira</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((inv) => {
                  const status = displayStatus(inv)
                  return (
                    <TableRow key={inv.id}>
                      <TableCell className="font-medium">{inv.email}</TableCell>
                      <TableCell>{inv.name}</TableCell>
                      <TableCell>{inv.license_number}</TableCell>
                      <TableCell>
                        <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(inv.expires_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        {status === "pending" ? (
                          <form action={revokeInvitationAction}>
                            <input type="hidden" name="invitationId" value={inv.id} />
                            <Button type="submit" variant="outline" tone="danger" size="sm">
                              Revocar
                            </Button>
                          </form>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="account-card">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Uso por profesional</CardTitle>
              <CardDescription>
                Métricas agregadas de uso (no clínicas). Rango activo: {usageRangeLabel(range)}.
              </CardDescription>
            </div>
            <UsageRangeFilter active={range} />
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <AdminUsageOverviewCards overview={usageOverview} />
          {usageOverview.totalConsultations === 0 ? (
            <p className="text-sm text-slate-500">
              Sin actividad registrada en este rango. Probá ampliar el rango a “Todo”.
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <AdminDoctorUsageTable rows={usageRows} />
          </div>
        </CardContent>
      </Card>

      <Card className="account-card">
        <CardHeader>
          <CardTitle>Resets de contraseña</CardTitle>
          <CardDescription>
            Links de un solo uso generados desde “Gestionar” en la tabla de médicos.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {passwordResets.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay resets de contraseña.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Médico</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Creado</TableHead>
                  <TableHead>Expira</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {passwordResets.map((reset) => {
                  const status = displayResetStatus(reset)
                  return (
                    <TableRow key={reset.id}>
                      <TableCell>
                        <div className="font-medium">{reset.doctor?.name ?? "—"}</div>
                        <div className="text-xs text-slate-500">{reset.doctor?.email ?? ""}</div>
                      </TableCell>
                      <TableCell>
                        <Badge tone={RESET_STATUS_TONE[status]}>{RESET_STATUS_LABEL[status]}</Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{formatDate(reset.created_at)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{formatDate(reset.expires_at)}</TableCell>
                      <TableCell className="text-right">
                        {/* Se usa reset.status (DB) y no el status derivado: un pending vencido sigue siendo revocable */}
                        {reset.status === "pending" ? (
                          <form action={revokePasswordResetAction}>
                            <input type="hidden" name="resetId" value={reset.id} />
                            <Button type="submit" variant="outline" tone="danger" size="sm">
                              Revocar
                            </Button>
                          </form>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="account-card">
        <CardHeader>
          <CardTitle>Médicos</CardTitle>
          <CardDescription>{doctors.length} médico(s) con cuenta.</CardDescription>
        </CardHeader>
        <CardContent>
          {doctors.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay médicos con cuenta.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Matrícula</TableHead>
                  <TableHead>Alta</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {doctors.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell className="font-medium">{doc.email}</TableCell>
                    <TableCell>{doc.name}</TableCell>
                    <TableCell>{doc.license_number}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatDate(doc.created_at)}
                    </TableCell>
                    <TableCell>
                      {doc.deactivated_at ? (
                        <Badge variant="destructive">Desactivada</Badge>
                      ) : (
                        <Badge tone="success">Activa</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <DoctorAccountActions
                        doctor={{
                          id: doc.id,
                          name: doc.name,
                          licenseNumber: doc.license_number,
                          deactivated: doc.deactivated_at !== null,
                        }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      </div>
    </main>
    </AdminFrame>
  )
}
