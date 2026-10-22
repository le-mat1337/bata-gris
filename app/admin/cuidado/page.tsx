import Link from "next/link"
import { requireAdmin } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { CareManagement } from "./management"
import { AdminFrame } from "@/components/layout/admin-frame"
import "@/components/care/care.css"
import "@/components/care/proto.css"
export const dynamic = "force-dynamic"

type Request = { id: string; mail: string; at: string }
// Piel de sc-admin-codigos (cuidador.html 2474–2518): mismo topbar, rótulos y tarjetas.
export default async function CareAdministration() {
  await requireAdmin()
  const hospitals = await createAdminClient().from("hospitals").select("id,name").eq("active", true).order("name")
  const requests = await (await createClient()).rpc("care_access_requests_list")
  const list = !requests.error && requests.data?.status === 200 ? (requests.data.items as Request[]) : null
  return (
    <AdminFrame>
    <div className="care-root">
      <div className="app-frame">
        <div className="app-shell" style={{ maxWidth: 960 }}>
          <div className="sc on" id="sc-admin-codigos">
            <header className="topbar">
              <div>
                <div className="t-logo">bata gris</div>
                <h1 className="t-title">Códigos</h1>
                <div className="t-sub">invitaciones y accesos de cuidado · solo administración</div>
              </div>
            </header>
            <main className="admin-care" style={{ flex: 1, overflowY: "auto", padding: 20 }}>
              <Link href="/admin" style={{ display: "inline-block", fontSize: "0.875rem", color: "var(--muted)", textDecoration: "underline", marginBottom: 16 }}>
                ← volver a administración
              </Link>
              <div className="slabel">solicitudes de acceso (pidieron código desde la landing)</div>
              <div style={{ marginBottom: 24 }}>
                {list === null ? (
                  <p role="alert">No pudimos cargar las solicitudes. Recargá para reintentar.</p>
                ) : list.length === 0 ? (
                  <div className="card c-dark" style={{ fontSize: "0.875rem", color: "var(--muted)" }}>
                    Todavía no hay solicitudes.
                  </div>
                ) : (
                  <div className="card">
                    {list.map((r) => (
                      <div className="li" key={r.id}>
                        <div className="li-body">
                          <div className="li-title">{r.mail}</div>
                          <div className="li-sub">{new Date(r.at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" })}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="slabel">códigos de invitación (para crear cuenta)</div>
              <p style={{ fontSize: "0.875rem", color: "var(--muted)", marginBottom: 12 }}>
                Invitá a pacientes y cuidadores a una ficha existente. El código es el enlace de la invitación y habilita el espacio de cuidado, no la historia clínica completa.
              </p>
              {hospitals.error ? <p role="alert">No pudimos cargar los hospitales. Recargá para reintentar.</p> : <CareManagement hospitals={hospitals.data ?? []} />}
            </main>
          </div>
        </div>
      </div>
    </div>
    </AdminFrame>
  )
}
