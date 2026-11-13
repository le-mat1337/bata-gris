import { NextResponse } from "next/server"
import { getLocale, getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { careInviteReturn } from "@/lib/care/contracts"
import { unbindBrowser } from "@/lib/care/reminder-server"
import { sameOrigin } from "@/lib/care/instruction-server"

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)

// Sin JavaScript el navegador muestra esta respuesta: misma explicación y reintento que la
// pantalla del cliente (components/auth/logout-error.tsx), nunca como éxito (C-11). En el idioma del pedido (ADR-042).
async function failure(reason: "connection" | "noticesOff", care: boolean) {
  const locale = await getLocale()
  const t = await getTranslations("common.logout")
  const text = reason === "connection" ? t("connection") : (await getTranslations("auth.logout"))("noticesOff")
  const title = escape(t("title"))
  const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · BataGris</title><style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#eef2ff;color:#1e293b}main{max-width:440px;margin:40px auto;padding:0 16px}div{background:#fff;border-top:4px solid #4f46e5;border-radius:14px;padding:24px}h1{font-size:24px;line-height:32px;margin:0 0 8px}p{color:#4f5b70;margin:0 0 20px}button{width:100%;min-height:48px;border:0;border-radius:10px;background:#4f46e5;color:#fff;font:600 16px system-ui,sans-serif}a{display:inline-block;margin-top:16px;min-height:44px;color:#3730a3;font-weight:600}</style></head><body><main><div><p><strong>BataGris</strong></p><h1>${title}</h1><p>${escape(text)}</p><form action="/logout" method="post">${care ? '<input type="hidden" name="care" value="1">' : ""}<button type="submit">${escape(t("retry"))}</button></form><a href="${care ? "/cuidado" : "/inicio"}">${escape(t("back"))}</a></div></main></body></html>`
  return new NextResponse(html, { status: 503, headers: { "Cache-Control": "private, no-store", "Content-Type": "text/html; charset=utf-8" } })
}

/** Cierra la sesión y redirige a /login. Solo POST (evita logout por GET prefetch). */
export async function POST(request: Request) {
  const data = await request.formData().catch(() => null)
  const care = data?.get("care") === "1"
  try { sameOrigin(request); await unbindBrowser() } catch {
    return failure("connection", care)
  }
  const next = careInviteReturn(data?.get("next"))
  const supabase = await createClient()
  const { error } = await supabase.auth.signOut({scope:"local"})
  if(error)return failure("noticesOff", care)
  // Relative Location preserves the browser origin behind a proxy as well as localhost aliases.
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: next ?? (care ? "/login?care=1" : "/login"),
      "Cache-Control": "private, no-store",
      "Clear-Site-Data": '"cache"',
    },
  })
}
