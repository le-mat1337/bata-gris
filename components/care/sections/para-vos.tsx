"use client"
import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { BookOpen, ChevronRight, Heart, Info, Leaf, MapPin, MessageCircle, PenLine, Pill, Search, Send, Sparkles, Users, Wind, type LucideIcon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { useToast } from "../proto/shell"
import { usePersonalProfile } from "../proto/profile"
import { coincideLugar, lugarTexto, nombrePais, porCercania, type Lugar } from "@/lib/care/location"
import { redDeEjemplo } from "@/lib/care/content/localized"
import { textoCatalogo } from "@/lib/care/catalogos"
import { RecursosApoyo } from "./recursos"
import { Card, CardTitle, Choices, PageHead, ScreenBody, Tag, btnSm } from "./ui"

// Para vos y Red (mockup 22): el contenido de ejemplo del prototipo tal cual, con botones reales, íconos con
// rótulo y el aviso de que es un ejemplo siempre a la vista. Nada se publica ni se inscribe de verdad.

type Tone = "purple" | "green" | "rose" | "teal" | "amber" | "neutral"
function Ejemplo({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-2xl bg-care-amber-soft px-4 py-3 text-[0.9375rem]">
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}
/* CU-10: «si está en Buenos Aires se relaciona con los de Buenos Aires; si está en México, con los de México». */
function DondeEstas({ donde }: { donde: Lugar | null }) {
  const t = useTranslations("careWellbeing"), locale = useLocale()
  if (!donde) return null
  const texto = lugarTexto(donde, locale)
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-[0.9375rem] text-care-muted">
      <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
      {texto ? (
        <span>{t.rich("paraVos.showingNear", { place: texto, b: (chunks) => <span className="font-medium text-care-ink">{chunks}</span> })}</span>
      ) : (
        <span>{t("paraVos.addPlace")}</span>
      )}
      <Link href="/cuidado/perfil" className="font-medium text-care-purple-ink underline underline-offset-2">
        {texto ? t("paraVos.change") : t("paraVos.completeInProfile")}
      </Link>
    </p>
  )
}
const ICONOS_EVENTO: Record<string, LucideIcon> = { presencial: Users, online: PenLine }

function ItemButton({ kind, tone, when, title, sub, icon: Icon, onClick }: { kind: string; tone: Tone; when: string; title: string; sub: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <li>
      <button type="button" className="cuidado-card flex w-full items-start gap-3 p-4 text-left hover:bg-care-bg2" onClick={onClick}>
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-care-${tone}-soft text-care-${tone}-ink`} aria-hidden="true">
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <Tag tone={tone}>{kind}</Tag>
            <span className="text-[0.9375rem] text-care-muted">{when}</span>
          </span>
          <span className="mt-1 block font-medium">{title}</span>
          <span className="block text-[0.9375rem] text-care-muted">{sub}</span>
        </span>
        <ChevronRight className="mt-3 h-5 w-5 text-care-subtle" aria-hidden="true" />
      </button>
    </li>
  )
}

/* Respiración 4-7-8 guiada («Ejercicio para bajar la ansiedad ahora»). */
const steps = [
  ["inhale", 4],
  ["hold", 7],
  ["exhale", 8],
] as const
function Breathing({ onClose }: { onClose: () => void }) {
  const t = useTranslations("careWellbeing"), tc = useTranslations("common")
  const [i, setI] = useState(0)
  const [left, setLeft] = useState<number>(steps[0][1])
  const [round, setRound] = useState(1)
  useEffect(() => {
    const t = setInterval(() => {
      setLeft((l) => {
        if (l > 1) return l - 1
        setI((x) => {
          const n = (x + 1) % steps.length
          if (n === 0) setRound((r) => r + 1)
          setLeft(steps[n][1])
          return n
        })
        return l
      })
    }, 1000)
    return () => clearInterval(t)
  }, [])
  const done = round > 4
  const scale = i === 0 ? 0.6 + (0.4 * (4 - left + 1)) / 4 : i === 1 ? 1 : 0.6 + (0.4 * left) / 8
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="cuidado-dialog text-center">
        <DialogTitle className="cuidado-title text-[1.375rem]">{t("breathing.title")}</DialogTitle>
        <DialogDescription className="text-care-muted">{t("breathing.description")}</DialogDescription>
        {done ? (
          <p className="my-4">{t("breathing.done")}</p>
        ) : (
          <>
            <div className="mx-auto my-2 grid h-36 w-36 place-items-center rounded-full bg-care-purple-soft" aria-hidden="true">
              <div className="h-28 w-28 rounded-full motion-safe:transition-transform motion-safe:duration-1000" style={{ background: "var(--care-grad)", opacity: 0.85, transform: `scale(${scale})` }} />
            </div>
            <p role="status" className="text-[1.25rem] font-medium">
              {t(`breathing.${steps[i][0]}`)} · {left}
            </p>
            <p className="text-care-muted">{t("breathing.cycle", { round })}</p>
          </>
        )}
        <button type="button" className="cuidado-btn-outline w-full" onClick={onClose}>
          {tc("ui.close")}
        </button>
      </DialogContent>
    </Dialog>
  )
}

export function ParaVosScreen() {
  const profile = usePersonalProfile(true)
  const toast = useToast()
  const t = useTranslations("careWellbeing"), locale = useLocale(), red = redDeEjemplo(locale)
  const [breath, setBreath] = useState(false)
  const gustos = profile.data?.gustos ?? []
  const donde: Lugar | null = profile.data ? { pais: profile.data.pais ?? "", ciudad: profile.data.ciudad ?? "" } : null
  // Con lugar: presenciales de la ciudad (o del país si no hay ciudad) y los online. Sin lugar: todo el ejemplo.
  const eventos = donde ? porCercania(red.eventos.filter((e) => !lugarTexto(donde) || coincideLugar(e, donde)), donde) : []
  const soon = () => toast(t("paraVos.soon"), "info")
  const event = () => toast(t("paraVos.eventExample"), "info")
  return (
    <ScreenBody wide>
      <PageHead title={t("paraVos.title")} sub={t("paraVos.sub")} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5">
          <section aria-labelledby="pv-dos" className="space-y-3">
            <h2 id="pv-dos" className="text-[1.0625rem] font-medium">
              {t("paraVos.twoMinutes")}
            </h2>
            <ul>
              <ItemButton kind={t("paraVos.breathingKind")} tone="purple" when="2 min" title={t("paraVos.breathingItem")} sub={t("paraVos.breathingItemSub")} icon={Wind} onClick={() => setBreath(true)} />
            </ul>
          </section>
          <section aria-labelledby="pv-ev" className="space-y-3">
            <h2 id="pv-ev" className="text-[1.0625rem] font-medium">
              {t("paraVos.events")}
            </h2>
            <Ejemplo>{t("paraVos.eventsExample")}</Ejemplo>
            <DondeEstas donde={donde} />
            <ul className="space-y-3" aria-label={t("paraVos.eventsLabel")}>
              {eventos.map((e) => (
                <ItemButton key={e.id} kind={e.tipo} tone={e.tono as Tone} when={e.cuando} title={e.titulo} sub={e.sub} icon={ICONOS_EVENTO[e.modo] ?? Users} onClick={event} />
              ))}
            </ul>
            {donde && lugarTexto(donde) && !eventos.some((e) => e.modo === "presencial") && <p className="text-[0.9375rem] text-care-muted">{t("paraVos.noInPerson", { place: lugarTexto(donde, locale) })}</p>}
          </section>
        </div>
        <div className="min-w-0 space-y-5">
          {profile.data && gustos.length === 0 ? (
            <Card>
              <div className="space-y-3 text-center">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-care-rose-soft text-care-rose-ink" aria-hidden="true">
                  <Sparkles className="h-6 w-6" />
                </span>
                <h2 className="text-[1.125rem] font-medium">{t("paraVos.likesEmptyTitle")}</h2>
                <p className="text-care-muted">{t("paraVos.likesEmptyText")}</p>
                <Link href="/cuidado/perfil" className="cuidado-btn mx-auto">
                  {t("paraVos.chooseLikes")}
                </Link>
              </div>
            </Card>
          ) : (
            // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
            <Card label="pv-gustos">
              <CardTitle id="pv-gustos" icon={Sparkles}>
                {t("paraVos.likesTitle")}
              </CardTitle>
              <div className="mt-3 flex flex-wrap gap-2">
                {gustos.map((g) => (
                  <Tag key={g} tone="purple">
                    {textoCatalogo(locale, "gustos", g)}
                  </Tag>
                ))}
              </div>
              <Link href="/cuidado/perfil" className="cuidado-btn-ghost -ml-3 mt-2 text-[0.9375rem]">
                {t("paraVos.changeLikes")}
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            </Card>
          )}
          <RecursosApoyo pais={profile.data?.pais} id="pv-recursos" />
          {/* i18n-ignore: «label» de Card es el id de aria-labelledby, no texto */}
          <Card label="pv-leen">
            <CardTitle id="pv-leen" icon={BookOpen}>
              {t("paraVos.readingTitle")}
            </CardTitle>
            <ul className="mt-2 divide-y divide-care-line">
              {(
                [
                  ["sayNo", "3 min"],
                  ["dontDisappear", "6 min"],
                  ["caregiverNeedsCare", "5 min"],
                ] as const
              ).map(([article, m]) => (
                <li key={article}>
                  <button type="button" className="flex min-h-12 w-full items-center gap-3 py-2 text-left" onClick={soon}>
                    <span className="care-literal min-w-0 flex-1">{t(`paraVos.articles.${article}`)}</span>
                    <span className="text-[0.9375rem] text-care-muted">{m}</span>
                    <ChevronRight className="h-5 w-5 text-care-subtle" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      {breath && <Breathing onClose={() => setBreath(false)} />}
    </ScreenBody>
  )
}

/* Red de cuidadoras: comunidad del prototipo con su contenido de ejemplo. */
// Los textos de cada grupo están en messages/*/careWellbeing.json (`red.groups.<id>`).
const GROUPS: { id: "alzheimer" | "cronica" | "primera" | "distancia"; state: ["active" | "new", Tone]; tone: Tone; icon: LucideIcon; filters: string[] }[] = [
  { id: "alzheimer", state: ["active", "green"], tone: "rose", icon: Heart, filters: ["adulto"] },
  { id: "cronica", state: ["active", "green"], tone: "teal", icon: Pill, filters: ["cronico", "adulto"] },
  { id: "primera", state: ["new", "rose"], tone: "purple", icon: Leaf, filters: ["adulto", "cronico", "discapacidad", "ninos"] },
  { id: "distancia", state: ["active", "green"], tone: "teal", icon: MapPin, filters: ["adulto", "cronico", "discapacidad", "ninos"] },
]
const FILTERS = ["todos", "adulto", "cronico", "discapacidad", "ninos"] as const
function Like({ n }: { n: number }) {
  const t = useTranslations("careWellbeing")
  const [on, setOn] = useState(false)
  return (
    <button type="button" className={`cuidado-btn-outline ${btnSm}`} aria-pressed={on} onClick={() => setOn((v) => !v)}>
      <Heart className={`h-5 w-5 ${on ? "fill-current text-care-rose-ink" : ""}`} aria-hidden="true" />
      {t("red.likes", { count: n + (on ? 1 : 0) })}
    </button>
  )
}
export function RedScreen() {
  const toast = useToast()
  const profile = usePersonalProfile(true)
  const t = useTranslations("careWellbeing"), locale = useLocale(), red = redDeEjemplo(locale)
  const donde: Lugar | null = profile.data ? { pais: profile.data.pais ?? "", ciudad: profile.data.ciudad ?? "" } : null
  const hayLugar = Boolean(donde && lugarTexto(donde))
  // Con lugar: lo del mismo país (primero la misma ciudad). Sin lugar: todo, con el aviso para completarlo.
  const posts = donde ? (hayLugar ? porCercania(red.publicaciones.filter((x) => coincideLugar({ pais: x.pais }, donde)), donde) : red.publicaciones) : []
  const encuentros = donde ? porCercania(red.encuentros.filter((x) => !hayLugar || coincideLugar(x, donde)), donde) : []
  const [q, setQ] = useState("")
  const [filtro, setFiltro] = useState("todos")
  const [post, setPost] = useState("")
  const textos = (g: (typeof GROUPS)[number]) => ({
    name: t(`red.groups.${g.id}.name`),
    sub: t(`red.groups.${g.id}.sub`),
    quote: t(`red.groups.${g.id}.quote`),
    tags: [t(`red.groups.${g.id}.tag1`), t(`red.groups.${g.id}.tag2`)],
  })
  const visible = (g: (typeof GROUPS)[number]) => {
    const x = textos(g)
    return (filtro === "todos" || g.filters.includes(filtro)) && (!q.trim() || [x.name, x.sub, x.quote, ...x.tags].join(" ").toLocaleLowerCase(locale).includes(q.trim().toLocaleLowerCase(locale)))
  }
  const abrir = (name: string) => toast(t("red.groupSoon", { name }), "info")
  const publicar = () => toast(post.trim() ? t("red.notOpenNotPosted") : t("red.writeSomething"), "info")
  const responder = () => toast(t("red.notOpen"), "info")
  const grupos = GROUPS.filter(visible)
  return (
    <ScreenBody wide>
      <PageHead title={t("red.title")} sub={t("red.sub")} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Ejemplo>{t("red.example")}</Ejemplo>
          <DondeEstas donde={donde} />
          <div>
            <label className="cuidado-label" htmlFor="red-q">
              {t("red.search")}
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-care-muted" aria-hidden="true" />
              <input id="red-q" className="cuidado-field" style={{ paddingLeft: "2.75rem" }} placeholder={t("red.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <Choices legend={t("red.filter")} name="red-f" options={FILTERS.map((f) => [f, t(`red.filters.${f}`)] as const)} value={filtro} allowNone={false} onChange={(v) => setFiltro(v ?? "todos")} />
          <section aria-labelledby="red-grupos" className="space-y-3">
            <h2 id="red-grupos" className="text-[1.0625rem] font-medium">
              {t("red.groupsTitle")}
            </h2>
            {grupos.length === 0 && <p className="text-care-muted">{t("red.noGroups")}</p>}
            <ul className="space-y-3" id="grupos-lista">
              {grupos.map((g) => ({ g, x: textos(g) })).map(({ g, x }) => (
                <li key={g.id}>
                  <button type="button" id={`grupo-${g.id}`} className="cuidado-card w-full p-4 text-left hover:bg-care-bg2" onClick={() => abrir(x.name)}>
                    <span className="flex flex-wrap items-center gap-3">
                      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-care-${g.tone}-soft text-care-${g.tone}-ink`} aria-hidden="true">
                        <g.icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">
                        <span className="block font-medium">{x.name}</span>
                        <span className="block text-[0.9375rem] text-care-muted">{x.sub}</span>
                      </span>
                      <Tag tone={g.state[1]}>{t(`red.states.${g.state[0]}`)}</Tag>
                    </span>
                    <span className="mt-3 block text-[0.9375rem] text-care-muted">{x.quote}</span>
                    <span className="mt-3 flex flex-wrap gap-2">
                      {x.tags.map((tag) => (
                        <Tag key={tag} tone={g.tone}>
                          {tag}
                        </Tag>
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="min-w-0 space-y-5">
          {/* i18n-ignore: «label» de Card es el id de aria-labelledby, no texto */}
          <Card label="red-contar" className="space-y-3">
            <CardTitle id="red-contar" icon={MessageCircle}>
              {t("red.shareTitle")}
            </CardTitle>
            <div>
              <label className="cuidado-label" htmlFor="nuevo-post">
                {t("red.shareLabel")}
              </label>
              <textarea id="nuevo-post" className="cuidado-field" rows={3} value={post} onChange={(e) => setPost(e.target.value)} placeholder={t("red.sharePlaceholder")} />
            </div>
            <button type="button" className="cuidado-btn" onClick={publicar}>
              <Send className="h-5 w-5" aria-hidden="true" />
              {t("red.publish")}
            </button>
          </Card>
          {/* i18n-ignore: «label» de Card es el id de aria-labelledby, no texto */}
          <Card label="red-enc">
            <CardTitle id="red-enc" icon={MapPin}>
              {hayLugar && donde ? t("red.meetupsNear", { place: donde.ciudad?.trim() || nombrePais(locale, donde.pais ?? "") }) : t("red.meetups")}
            </CardTitle>
            <ul className="mt-2 divide-y divide-care-line" aria-label={t("red.meetupsLabel")}>
              {encuentros.map((x) => (
                <li key={x.id} className="flex items-start gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{x.titulo}</span>
                    <span className="block text-[0.9375rem] text-care-muted">{x.cuando}</span>
                  </span>
                  <Tag tone={x.tono as Tone}>{x.cupo}</Tag>
                </li>
              ))}
            </ul>
            {hayLugar && donde && !encuentros.some((x) => x.pais !== "*") && <p className="mt-2 text-[0.9375rem] text-care-muted">{t("red.noMeetups", { place: lugarTexto(donde, locale) })}</p>}
          </Card>
          <section aria-labelledby="red-posts" className="space-y-3">
            <h2 id="red-posts" className="text-[1.0625rem] font-medium">
              {t("red.postsTitle")}
            </h2>
            <ul className="space-y-3" id="post-lista">
              {posts.length === 0 && hayLugar && donde && <li className="text-care-muted">{t("red.noPosts", { country: nombrePais(locale, donde.pais ?? "") })}</li>}
              {posts.map(({ id, inicial: ini, autor, ciudad, sub, texto: text, likes: n }) => (
                <li key={id} className="cuidado-card p-4">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-care-rose-soft font-medium text-care-rose-ink" aria-hidden="true">
                      {ini}
                    </span>
                    <span>
                      <span className="block font-medium">
                        {autor} · {ciudad}
                      </span>
                      <span className="block text-[0.9375rem] text-care-muted">{sub}</span>
                    </span>
                  </div>
                  <p className="mt-3">{text}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Like n={n} />
                    <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={responder}>
                      <MessageCircle className="h-5 w-5" aria-hidden="true" />
                      {t("red.reply")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </ScreenBody>
  )
}
