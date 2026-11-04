import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { careInviteReturn } from "@/lib/care/contracts"
import { unbindBrowser } from "@/lib/care/reminder-server"
import { sameOrigin } from "@/lib/care/instruction-server"

// Sin JavaScript el navegador muestra esta respuesta: misma explicación y reintento que la
// pantalla del cliente (components/auth/logout-error.tsx), nunca como éxito (C-11).
function failure(text: string, care: boolean) {
  const html = `<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No pudimos cerrar la sesión · BataGris</title><style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#eef2ff;color:#1e293b}main{max-width:440px;margin:40px auto;padding:0 16px}div{background:#fff;border-top:4px solid #4f46e5;border-radius:14px;padding:24px}h1{font-size:24px;line-height:32px;margin:0 0 8px}p{color:#4f5b70;margin:0 0 20px}button{width:100%;min-height:48px;border:0;border-radius:10px;background:#4f46e5;color:#fff;font:600 16px system-ui,sans-serif}a{display:inline-block;margin-top:16px;min-height:44px;color:#3730a3;font-weight:600}</style></head><body><main><div><p><strong>BataGris</strong></p><h1>No pudimos cerrar la sesión</h1><p>${text}</p><form action="/logout" method="post">${care ? '<input type="hidden" name="care" value="1">' : ""}<button type="submit">Volver a intentar</button></form><a href="${care ? "/cuidado" : "/inicio"}">Volver a BataGris</a></div></main></body></html>`
  return new NextResponse(html, { status: 503, headers: { "Cache-Control": "private, no-store", "Content-Type": "text/html; charset=utf-8" } })
}

/** Cierra la sesión y redirige a /login. Solo POST (evita logout por GET prefetch). */
export async function POST(request: Request) {
  const data = await request.formData().catch(() => null)
  const care = data?.get("care") === "1"
  try { sameOrigin(request); await unbindBrowser() } catch {
    return failure("Revisá la conexión y volvé a intentar. Hasta que se cierre, los avisos de este navegador pueden seguir apareciendo.", care)
  }
  const next = careInviteReturn(data?.get("next"))
  const supabase = await createClient()
  const { error } = await supabase.auth.signOut({scope:"local"})
  if(error)return failure("Los avisos de este navegador ya se desactivaron, pero no pudimos comprobar el cierre de la sesión. Revisá la conexión y volvé a intentar.", care)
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
