"use client"
import { useActionState, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Ban, Building2, Check, KeyRound, Plus, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { StatusTag } from "@/components/ui/status-tag"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { confirmAction } from "@/components/ui/confirm-dialog"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import { ARGENTINE_ZONES, zoneCity } from "@/lib/ui-zones"
import { createPasswordResetAction } from "../actions"
import { resetFormInitialState } from "../form-state"
type Hospital = { id: string; name: string; zone: string; active: boolean }
type Person = {
  user_id: string
  hospital_id: string
  name: string
  email: string
  role: string
  deactivated_at: string | null
}
const sr = (chunks: ReactNode) => <span className="sr-only">{chunks}</span>
function Reset({ id, name }: { id: string; name: string }) {
  const t = useTranslations("admin")
  const [state, action, busy] = useActionState(createPasswordResetAction, resetFormInitialState)
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="doctorId" value={id} />
      {!state.resetLink && (
        <Button type="submit" variant="outline" disabled={busy}>
          <KeyRound aria-hidden="true" />
          {t.rich("hospitals.resetLinkButton", { name, sr })}
        </Button>
      )}
      {state.message && (
        <p role="status" className="text-body-sm">
          {state.message}
        </p>
      )}
      {state.resetLink && <Input readOnly value={state.resetLink} aria-label={t("share.resetLink")} onFocus={(e) => e.currentTarget.select()} className="font-mono text-body-sm" />}
    </form>
  )
}
/** Hospitales y equipos (rework L4): hospitales con estado y zona en palabras; edición en un panel lateral. */
export function HospitalManagement({ hospitals, people }: { hospitals: Hospital[]; people: Person[] }) {
  const t = useTranslations("admin")
  const router = useRouter()
  const [editing, setEditing] = useState<Hospital | "new" | null>(null)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState("")
  const [hospitalFilter, setHospitalFilter] = useState("")
  async function send(data: unknown) {
    if (busy) return false
    setBusy(true)
    setMessage("")
    try {
      const r = await fetch("/api/admin/hospitals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
      const d = await r.json()
      if (!r.ok) throw Error(d.error)
      setMessage(t("hospitals.changeSaved"))
      router.refresh()
      return true
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t("hospitals.saveFailed"))
      return false
    } finally {
      setBusy(false)
    }
  }
  const current = editing === "new" ? null : editing
  const zones = current && !ARGENTINE_ZONES.some((z) => z.zone === current.zone) ? [...ARGENTINE_ZONES, { zone: current.zone, city: zoneCity(current.zone) }] : ARGENTINE_ZONES
  const q = filter.trim().toLowerCase()
  const staff = people.filter((p) => (!q || (p.name + " " + p.email).toLowerCase().includes(q)) && (!hospitalFilter || p.hospital_id === hospitalFilter))
  return (
    <div className="space-y-4">
      {message && (
        <p role="status" className="rounded-control border border-line bg-surface-muted p-3 text-body-sm">
          {message}
        </p>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section aria-labelledby="admin-hospitales" className="min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 id="admin-hospitales" className="text-section">
                {t("hospitals.title")}
              </h2>
              <span className="tag tone-neutral tabular-nums">{hospitals.length}</span>
            </div>
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden="true" />
              {t("hospitals.newHospital")}
            </Button>
          </div>
          <ul className="divide-y divide-line">
            {hospitals.map((h) => {
              const count = people.filter((p) => p.hospital_id === h.id).length
              return (
                <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-control bg-surface-muted text-ink-muted" aria-hidden="true">
                      <Building2 className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="break-words text-body font-semibold">{h.name}</h3>
                      <p className="text-body-sm text-ink-muted">
                        {t("hospitals.meta", { city: zoneCity(h.zone), count })}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {h.active ? (
                      <StatusTag tone="success" icon={<Check aria-hidden="true" />}>
                        {t("hospitals.active")}
                      </StatusTag>
                    ) : (
                      <StatusTag tone="neutral" dashed icon={<Ban aria-hidden="true" />}>
                        {t("hospitals.inactive")}
                      </StatusTag>
                    )}
                    <Button variant="outline" onClick={() => setEditing(h)}>
                      {t.rich("hospitals.edit", { name: h.name, sr })}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
        <section aria-labelledby="admin-equipo" className="min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <h2 id="admin-equipo" className="text-section">
                {t("hospitals.staffTitle")}
              </h2>
              <span className="tag tone-neutral tabular-nums">{people.length}</span>
            </div>
            <p className="text-body-sm text-ink-muted">{t("hospitals.staffSub")}</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="relative block min-w-0 flex-1">
              <span className="sr-only">{t("hospitals.searchLabel")}</span>
              <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("hospitals.searchPlaceholder")} className="pl-11" />
            </label>
            <label className="flex items-center gap-2 text-body-sm">
              <span className="shrink-0 text-ink-muted">{t("hospitals.hospitalFilter")}</span>
              <NativeSelect value={hospitalFilter} onChange={(e) => setHospitalFilter(e.target.value)} className="w-auto min-w-[12rem]">
                <option value="">{t("hospitals.all")}</option>
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </NativeSelect>
            </label>
          </div>
          {staff.length ? (
            <ul className="divide-y divide-line">
              {staff.map((p) => (
                <li key={p.user_id} className="space-y-3 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <PatientAvatar name={p.name.replace(/^(Dr|Dra)\.?\s+/i, "")} />
                      <div className="min-w-0">
                        <h3 className="break-words text-body font-semibold">
                          {p.name} <span className="font-normal text-ink-muted">· {p.role === "doctor" ? t("common.doctor") : t("common.secretary")}</span>
                        </h3>
                        <p className="break-all text-body-sm text-ink-muted">
                          {p.email} · {hospitals.find((h) => h.id === p.hospital_id)?.name}
                        </p>
                      </div>
                    </div>
                    {p.deactivated_at ? (
                      <StatusTag tone="neutral" dashed icon={<Ban aria-hidden="true" />}>
                        {t("common.accountDeactivated")}
                      </StatusTag>
                    ) : (
                      <StatusTag tone="success" icon={<Check aria-hidden="true" />}>
                        {t("common.accountActive")}
                      </StatusTag>
                    )}
                  </div>
                  <div className="flex flex-wrap items-start gap-2">
                    {!p.deactivated_at && <Reset id={p.user_id} name={p.name} />}
                    {p.deactivated_at ? (
                      <Button variant="outline" disabled={busy} onClick={() => void send({ kind: "account", id: p.user_id, active: true })}>
                        {t.rich("hospitals.reactivate", { name: p.name, sr })}
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        tone="danger"
                        disabled={busy}
                        onClick={async () => {
                          if (
                            await confirmAction({
                              title: t("common.deactivateTitle", { name: p.name }),
                              description: t("hospitals.deactivateDescription"),
                              confirmLabel: t("hospitals.deactivate"),
                              cancelLabel: t("common.cancel"),
                              tone: "danger",
                            })
                          )
                            void send({ kind: "account", id: p.user_id, active: false })
                        }}
                      >
                        {t.rich("hospitals.deactivateButton", { name: p.name, sr })}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body-sm text-ink-muted">{t("hospitals.noMatch")}</p>
          )}
        </section>
      </div>
      <Sheet open={editing !== null} onOpenChange={(open) => !open && !busy && setEditing(null)}>
        <SheetContent side="right" overlayClassName="bg-[#1e293b66]" className="flex w-full flex-col gap-0 border-line bg-surface p-0 sm:max-w-[440px]">
          <div className="shrink-0 border-b border-line px-5 py-4 pr-14">
            <SheetTitle className="text-section">{current ? t("hospitals.editTitle") : t("hospitals.createTitle")}</SheetTitle>
            <SheetDescription className="text-body-sm text-ink-muted">{current ? current.name : t("hospitals.sheetDescription")}</SheetDescription>
          </div>
          {editing !== null && (
            <form
              key={current?.id ?? "new"}
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={async (e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                const ok = await send({
                  kind: "hospital",
                  ...(current ? { id: current.id } : {}),
                  name: f.get("name"),
                  zone: f.get("zone"),
                  active: f.get("active") === "on",
                })
                if (ok) setEditing(null)
              }}
            >
              <fieldset disabled={busy} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
                <div className="space-y-1.5">
                  <label htmlFor="hospital-nombre" className="block text-body-sm font-semibold">
                    {t("common.name")}
                  </label>
                  <Input id="hospital-nombre" name="name" defaultValue={current?.name} minLength={2} maxLength={160} required />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="hospital-zona" className="block text-body-sm font-semibold">
                    {t("hospitals.zone")}
                  </label>
                  <NativeSelect id="hospital-zona" name="zone" defaultValue={current?.zone ?? "America/Argentina/Tucuman"} required aria-describedby="hospital-zona-ayuda">
                    {zones.map((z) => (
                      <option key={z.zone} value={z.zone}>
                        {z.city} ({z.zone})
                      </option>
                    ))}
                  </NativeSelect>
                  <p id="hospital-zona-ayuda" className="text-body-sm text-ink-muted">
                    {t("hospitals.zoneHint")}
                  </p>
                </div>
                <label className="flex min-h-11 items-start gap-3 py-1">
                  <input type="checkbox" name="active" defaultChecked={current?.active ?? true} className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
                  <span>
                    <span className="block text-body-sm font-semibold">{t("hospitals.activeHospital")}</span>
                    <span className="block text-body-sm text-ink-muted">{t("hospitals.activeHint")}</span>
                  </span>
                </label>
              </fieldset>
              <div className="flex shrink-0 flex-wrap gap-2 border-t border-line px-5 py-4">
                <Button type="submit" disabled={busy}>
                  <Check aria-hidden="true" />
                  {t("hospitals.save")}
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>
                  {t("common.cancel")}
                </Button>
              </div>
            </form>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
