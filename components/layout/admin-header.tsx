/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"

import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowLeft, ChevronDown, Heart, LogOut, UserRound } from "lucide-react"
import { AccountAvatar } from "@/components/layout/account-avatar"
import { BrandMark } from "@/components/layout/brand-mark"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function AdminHeader({ name, clinical, hasCare }: { name: string; clinical: boolean; hasCare: boolean }) {
  const t = useTranslations("staffShell")
  return (
    <header className="app-header sticky top-0 z-30 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex min-h-16 max-w-page items-center gap-3 px-4 sm:px-6">
        <Link href="/admin" aria-label={t("adminHeader.homeLink")} className="rounded-control">
          <BrandMark />
        </Link>
        <span className="hidden border-l border-line pl-3 text-body font-semibold text-ink-muted sm:inline">{t("account.admin")}</span>
        <div className="ml-auto flex items-center gap-2">
          {clinical && (
            <Link
              href="/inicio"
              className="ui-button button-ghost tone-brand hidden min-h-11 items-center gap-2 rounded-control px-3 text-body-sm font-semibold sm:inline-flex"
            >
              <ArrowLeft className="size-[1.125rem]" aria-hidden="true" />
              {t("adminHeader.clinicalApp")}
            </Link>
          )}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger
              aria-label={t("account.menu", { name })}
              className="inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-ink hover:bg-surface-muted"
            >
              <AccountAvatar name={name} />
              <span className="hidden max-w-44 truncate text-body-sm font-medium lg:inline">{name}</span>
              <ChevronDown className="hidden size-[1.125rem] text-ink-muted lg:block" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)] rounded-card p-2">
              <div className="flex items-center gap-3 px-3 py-2">
                <AccountAvatar name={name} className="h-10 w-10" />
                <div className="min-w-0">
                  <p className="truncate text-body-sm font-semibold">{name}</p>
                  <p className="text-meta text-ink-muted">{t("account.admin")}</p>
                </div>
              </div>
              <DropdownMenuSeparator />
              {clinical && (
                <>
                  <DropdownMenuItem asChild>
                    <Link href="/inicio" className="min-h-11 gap-3 text-body-sm">
                      <ArrowLeft className="text-ink-muted" aria-hidden="true" />
                      {t("adminHeader.clinicalApp")}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/profile" className="min-h-11 gap-3 text-body-sm">
                      <UserRound className="text-ink-muted" aria-hidden="true" />
                      {t("account.profile")}
                    </Link>
                  </DropdownMenuItem>
                </>
              )}
              {hasCare && (
                <DropdownMenuItem asChild>
                  <a href="/cuidado" className="min-h-11 gap-3 text-body-sm">
                    <Heart className="text-ink-muted" aria-hidden="true" />
                    {t("account.care")}
                  </a>
                </DropdownMenuItem>
              )}
              {(clinical || hasCare) && <DropdownMenuSeparator />}
              <form action="/logout" method="post">
                <DropdownMenuItem asChild>
                  <button type="submit" className="min-h-11 w-full gap-3 text-body-sm">
                    <LogOut className="text-ink-muted" aria-hidden="true" />
                    {t("account.signOut")}
                  </button>
                </DropdownMenuItem>
              </form>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
