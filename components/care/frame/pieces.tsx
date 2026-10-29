"use client"
import type { ReactNode } from "react"
import Link from "next/link"
import * as AlertDialog from "@radix-ui/react-alert-dialog"
import { ArrowLeft, LogOut, X } from "lucide-react"

export const MASCOTA = "/care/brand/mascota.png"

export function Mascota({ className, alt = "" }: { className?: string; alt?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- Imagen local fija, sin optimización remota.
  return <img src={MASCOTA} alt={alt} width={219} height={320} className={className ?? "h-11 w-auto"} />
}

/** Marco de acceso (mockup 15): columna clara en celulares; tarjeta centrada en escritorio. */
export function AccessCard({ children, back, wide = false }: { children: ReactNode; back?: { href: string; label?: string }; wide?: boolean }) {
  return (
    <div className="min-h-[100dvh] bg-[radial-gradient(ellipse_at_30%_20%,rgba(106,79,192,.14),transparent_60%)] px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))] lg:py-12">
      <div className={`mx-auto ${wide ? "max-w-[960px]" : "max-w-[480px]"} space-y-6 lg:rounded-[28px] lg:border lg:border-care-line lg:bg-care-surface lg:p-10 lg:shadow-[0_20px_60px_rgba(42,33,72,.08)]`}>
        {back && (
          <Link href={back.href} className="cuidado-btn-ghost -ml-3">
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            {back.label ?? "Volver"}
          </Link>
        )}
        {children}
      </div>
    </div>
  )
}

/** Primer ingreso (L9, mockup 25): fuera del marco; en escritorio, a la izquierda, el panel de marca con la frase. */
export function MarcaFrame({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100dvh] lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="cuidado-marca sticky top-0 hidden h-[100dvh] flex-col justify-between p-12 lg:flex">
        <p className="cuidado-etiqueta !text-[color:var(--bandada-celeste)]">Bata Gris</p>
        <div className="space-y-6">
          <Mascota className="h-56 w-auto" />
          <p className="cuidado-frase text-[2.25rem] leading-tight text-[color:var(--bandada-rosa)]">Cuidamos a quienes cuidan.</p>
          <p className="max-w-[38ch] text-[1.0625rem]">Medicación, turnos, gastos y lo que pasa cada día, en un solo lugar y compartido con tu familia.</p>
        </div>
        <div className="cuidado-cielo h-2 rounded-full" aria-hidden="true" />
      </div>
      <div className="flex items-center justify-center px-[18px] pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] min-[680px]:px-10 lg:py-12">
        <div className="w-full max-w-[520px] space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <Mascota className="h-16 w-auto" />
            <p className="cuidado-frase text-[1.25rem] text-care-purple-ink">Cuidamos a quienes cuidan.</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  )
}

export function AccessHead({ title, sub, mascot = false, center = true, titleId }: { title: ReactNode; sub?: ReactNode; mascot?: boolean; center?: boolean; titleId?: string }) {
  return (
    <div className={`space-y-2 ${center ? "text-center" : ""}`}>
      {mascot && <Mascota className="mx-auto h-28 w-auto" />}
      <p className="cuidado-brand">Bata Gris</p>
      <h1 id={titleId} className="cuidado-title text-[1.875rem] leading-tight">
        {title}
      </h1>
      {sub && <p className="text-care-muted">{sub}</p>}
    </div>
  )
}

/** Mensaje con ícono, para enlaces vencidos y estados sin salida (mockup 15). */
export function AccessNotice({ icon, tone, title, children, actions }: { icon: ReactNode; tone: "danger" | "amber"; title: string; children?: ReactNode; actions?: ReactNode }) {
  const ring = tone === "danger" ? "bg-care-danger-soft text-care-danger-ink" : "bg-care-amber-soft text-care-amber-ink"
  return (
    <>
      <div className="space-y-4 text-center">
        <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${ring}`} aria-hidden="true">
          {icon}
        </span>
        <p className="cuidado-brand">Bata Gris</p>
        <h1 className="cuidado-title text-[1.75rem] leading-tight">{title}</h1>
        {children}
      </div>
      {actions && <div className="flex flex-col gap-2">{actions}</div>}
    </>
  )
}

export function CareAlert({ children, tone = "danger", role = "alert" }: { children: ReactNode; tone?: "danger" | "ok" | "info"; role?: "alert" | "status" }) {
  const cls = tone === "danger" ? "border-care-danger-ink/40 bg-care-danger-soft" : tone === "ok" ? "border-care-green-ink/30 bg-care-green-soft" : "border-care-purple/40 bg-care-purple-soft"
  return (
    <div role={role} className={`rounded-2xl border p-4 text-[0.9375rem] ${cls}`}>
      {children}
    </div>
  )
}

export const LOGOUT_TEXT = "Se descarta lo que no guardaste. La próxima vez que entres vas a necesitar tu mail y contraseña. Se desactivan los avisos de esta cuenta en este navegador."

/** Confirmación de salida: el envío lo hace el formulario oculto del marco. */
export function LogoutDialog({ open, onOpenChange, form, returnFocus }: { open: boolean; onOpenChange: (open: boolean) => void; form: string; returnFocus?: () => HTMLElement | null }) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-[#2a214866]" />
        <AlertDialog.Content
          className="cuidado-dialog fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 p-6"
          onCloseAutoFocus={(e) => {
            const el = returnFocus?.()
            if (!el?.isConnected) return
            e.preventDefault()
            el.focus()
          }}
        >
          <AlertDialog.Title className="text-[1.375rem]">Vas a cerrar sesión</AlertDialog.Title>
          <AlertDialog.Description className="mt-3 text-care-muted">{LOGOUT_TEXT}</AlertDialog.Description>
          <div className="mt-6 flex flex-col gap-2">
            {/* Sin AlertDialog.Action: desmontaba el botón antes de enviar el formulario. Se envía y después se cierra,
                para que el aviso de salida sin conexión (ReminderSession) quede accesible. */}
            <button
              type="button"
              className="cuidado-btn w-full"
              onClick={() => {
                ;(document.getElementById(form) as HTMLFormElement | null)?.requestSubmit()
                onOpenChange(false)
              }}
            >
              <LogOut className="h-5 w-5" aria-hidden="true" />
              Cerrar sesión
            </button>
            <AlertDialog.Cancel className="cuidado-btn-outline w-full">Cancelar</AlertDialog.Cancel>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

export function CloseButton({ label = "Cerrar" }: { label?: string }) {
  return (
    <>
      <X className="h-5 w-5" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </>
  )
}

/** Aviso dentro del portal (por ejemplo, un recordatorio que ya no está disponible). */
export function PortalNotice({ title, children, back = "/cuidado" }: { title: string; children: ReactNode; back?: string }) {
  return (
    <div className="care-heading space-y-4">
      <h1 className="cuidado-title text-[1.75rem] leading-tight">{title}</h1>
      <p className="text-care-muted">{children}</p>
      <Link href={back} className="cuidado-btn-outline">
        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        Volver al inicio
      </Link>
    </div>
  )
}
