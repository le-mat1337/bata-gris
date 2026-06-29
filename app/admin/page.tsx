import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
import { listDoctors, listInvitations } from "@/lib/admin/queries"
import { getAdminDoctorUsageRows, summarizeUsageOverview } from "@/lib/admin/usage-analytics"
import { normalizeUsageRange, rangeToFilters, usageRangeLabel } from "@/lib/admin/usage-range"
import type { InvitationRow } from "@/lib/admin/invitations"
import { InviteDoctorForm } from "./invite-doctor-form"
import { UsageRangeFilter } from "./usage-range-filter"
import { AdminUsageOverviewCards } from "@/components/admin/admin-usage-overview"
import { AdminDoctorUsageTable } from "@/components/admin/admin-doctor-usage-table"
import { revokeInvitationAction } from "./actions"
import { APP_NAME } from "@/lib/brand"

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

const STATUS_VARIANT: Record<DisplayStatus, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "default",
  accepted: "secondary",
  revoked: "destructive",
  expired: "outline",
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

  // Rango de fecha del panel de uso (normalizado: inválido → default 30d).
  const { range: rangeParam } = await searchParams
  const range = normalizeUsageRange(rangeParam)

  const [invitations, doctors, usageRows] = await Promise.all([
    listInvitations(),
    listDoctors(),
    getAdminDoctorUsageRows(rangeToFilters(range)),
  ])
  const usageOverview = summarizeUsageOverview(usageRows)

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-8">
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Administración de {APP_NAME}
          </h1>
          <p className="text-sm text-slate-500">
            Alta de médicos por invitación. El registro público está deshabilitado.
          </p>
        </header>

      <Card>
        <CardHeader>
          <CardTitle>Invitar doctor</CardTitle>
          <CardDescription>
            Generá un enlace de un solo uso y pasáselo al médico. El enlace se muestra una sola vez.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InviteDoctorForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Invitaciones</CardTitle>
          <CardDescription>{invitations.length} invitación(es).</CardDescription>
        </CardHeader>
        <CardContent>
          {invitations.length === 0 ? (
            <p className="text-sm text-gray-500">Todavía no hay invitaciones.</p>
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
                        <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABEL[status]}</Badge>
                      </TableCell>
                      <TableCell className="text-sm text-gray-500">
                        {formatDate(inv.expires_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        {status === "pending" ? (
                          <form action={revokeInvitationAction}>
                            <input type="hidden" name="invitationId" value={inv.id} />
                            <Button type="submit" variant="outline" size="sm">
                              Revocar
                            </Button>
                          </form>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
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

      <Card>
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

      <Card>
        <CardHeader>
          <CardTitle>Médicos</CardTitle>
          <CardDescription>{doctors.length} médico(s) con cuenta.</CardDescription>
        </CardHeader>
        <CardContent>
          {doctors.length === 0 ? (
            <p className="text-sm text-gray-500">Todavía no hay médicos con cuenta.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Matrícula</TableHead>
                  <TableHead>Alta</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {doctors.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell className="font-medium">{doc.email}</TableCell>
                    <TableCell>{doc.name}</TableCell>
                    <TableCell>{doc.license_number}</TableCell>
                    <TableCell className="text-sm text-gray-500">
                      {formatDate(doc.created_at)}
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
  )
}
