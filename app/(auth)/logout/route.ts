import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { careInviteReturn } from "@/lib/care/contracts"
import { unbindBrowser } from "@/lib/care/reminder-server"
import { sameOrigin } from "@/lib/care/instruction-server"

/** Cierra la sesión y redirige a /login. Solo POST (evita logout por GET prefetch). */
export async function POST(request: Request) {
  try { sameOrigin(request); await unbindBrowser() } catch {
    return new NextResponse("No se comprobó la baja remota de avisos ni el cierre de sesión. Reintentá con conexión. Los mensajes en tránsito pueden seguir apareciendo.", { status: 503, headers: { "Cache-Control": "private, no-store", "Content-Type": "text/plain; charset=utf-8" } })
  }
  const data = await request.formData().catch(() => null)
  const next = careInviteReturn(data?.get("next"))
  const supabase = await createClient()
  const { error } = await supabase.auth.signOut({scope:"local"})
  if(error)return new NextResponse("Los avisos de este navegador se desactivaron en el servidor, pero no se comprobó el cierre de sesión. Reintentá con conexión.", {status:503,headers:{"Cache-Control":"private, no-store","Content-Type":"text/plain; charset=utf-8"}})
  // Relative Location preserves the browser origin behind a proxy as well as localhost aliases.
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: next ?? (data?.get("care") === "1" ? "/login?care=1" : "/login"),
      "Cache-Control": "private, no-store",
      "Clear-Site-Data": '"cache"',
    },
  })
}
