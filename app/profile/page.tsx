import { staffSession } from "@/lib/scheduling/session"
import { redirect } from "next/navigation"
import { LogOut } from "lucide-react"
import { createClient } from "@/lib/supabase/server"
import { isCurrentUserAdmin } from "@/lib/admin/auth"
import { AppShell } from "@/components/layout/app-shell"
import { AccountUnavailable, MinimalFrame } from "@/components/layout/minimal-frame"
import { shellAccount, shellKey } from "@/components/layout/shell-data"
import { APP_NAME } from "@/lib/brand"
import { ProfileForm } from "./profile-form"
import { staffAppMetadata, staffAppViewport } from "@/lib/pwa/staff-app"

// Monta el AppShell, que ofrece «Instalar BataGris»: necesita el mismo manifest que (protected).
export const metadata = staffAppMetadata
export const viewport = staffAppViewport

/**
 * Perfil (mockup 03). Requiere sesión (el proxy ya redirige sin sesión; acá se vuelve a
 * chequear server-side). Vive fuera de (protected): ese layout redirige acá a los médicos
 * sin matrícula, que completan el perfil en una pantalla propia antes de entrar a la app.
 */
export default async function ProfilePage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  const [auth, care] = await Promise.all([staffSession(), supabase.from("care_profiles").select("user_id").maybeSingle()])
  const hasCare = !care.error && Boolean(care.data)
  const email = user.email ?? ""

  if (auth.staff?.role === "secretary") {
    const account = await shellAccount({ ...auth, staff: auth.staff }, hasCare)
    return (
      <AppShell key={shellKey(auth.staff)} account={account}>
        <ProfileLayout email={email} hospital={account.hospitalName} role="Secretaría">
          <ProfileForm mode="secretary" initial={{ name: auth.staff.name, license_number: "" }} />
        </ProfileLayout>
      </AppShell>
    )
  }

  const { data: doctor } = await supabase.from("doctors").select("name, license_number").eq("id", user.id).maybeSingle()

  // Con el signup cerrado, un perfil médico solo nace al aceptar una invitación.
  // Si no existe perfil y el usuario no es admin, no se permite crearlo desde acá
  // (la action también lo bloquea).
  if (!doctor && !(await isCurrentUserAdmin())) return <AccountUnavailable hasCare={hasCare} />

  if (!doctor?.license_number) {
    return (
      <MinimalFrame>
        <main id="contenido" className="mx-auto max-w-[480px] space-y-6 px-4 py-10">
          <div className="space-y-2">
            <h1 className="text-title-sm">Completá tu perfil</h1>
            <p className="text-body text-ink-muted">
              Para empezar a usar {APP_NAME} necesitamos tu nombre y tu matrícula. Se usan en las consultas que confirmes.
            </p>
          </div>
          <ProfileForm mode="first" email={email} initial={{ name: doctor?.name ?? "", license_number: "" }} />
        </main>
      </MinimalFrame>
    )
  }

  const initial = { name: doctor.name ?? "", license_number: doctor.license_number }
  const content = (hospital?: string) => (
    <ProfileLayout email={email} hospital={hospital} role="Médico">
      <ProfileForm mode="doctor" initial={initial} />
    </ProfileLayout>
  )
  // Un perfil médico sin personal habilitado (p. ej. bootstrap de admin) no entra a la app clínica.
  if (!auth.staff) return <MinimalFrame>{content()}</MinimalFrame>
  const account = await shellAccount({ ...auth, staff: auth.staff }, hasCare)
  return (
    <AppShell key={shellKey(auth.staff)} account={account}>
      {content(account.hospitalName)}
    </AppShell>
  )
}

function ProfileLayout({
  email,
  hospital,
  role,
  children,
}: {
  email: string
  hospital?: string
  role: string
  children: React.ReactNode
}) {
  const rows: [string, string | undefined][] = [
    ["Email", email],
    ["Hospital", hospital],
    ["Rol", role],
  ]
  return (
    <div className="mx-auto max-w-reading space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <div className="space-y-1">
        <h1 className="text-title-sm sm:text-title">Mi perfil</h1>
        <p className="text-body text-ink-muted">Tus datos en {APP_NAME}.</p>
      </div>
      <section className="space-y-4 rounded-card border border-line bg-surface p-5 sm:p-6" aria-labelledby="perfil-cuenta">
        <h2 id="perfil-cuenta" className="text-block">
          Cuenta
        </h2>
        <dl className="grid gap-x-6 gap-y-3 text-body-sm sm:grid-cols-[9rem_1fr]">
          {rows
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-ink-muted">{label}</dt>
                <dd className="break-words font-medium">{value}</dd>
              </div>
            ))}
        </dl>
        <p className="text-body-sm text-ink-muted">Para cambiar el email, el hospital o el rol, pedíselo a administración.</p>
      </section>
      {children}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-5 sm:p-6" aria-labelledby="perfil-sesion">
        <div>
          <h2 id="perfil-sesion" className="text-block">
            Sesión
          </h2>
          <p className="text-body-sm text-ink-muted">Cerrá la sesión si usás una computadora compartida.</p>
        </div>
        <form action="/logout" method="post">
          <button
            type="submit"
            className="ui-button button-outline tone-neutral inline-flex min-h-11 items-center gap-2 rounded-control border px-4 text-body-sm font-semibold"
          >
            <LogOut className="size-4" aria-hidden="true" />
            Salir
          </button>
        </form>
      </section>
    </div>
  )
}
