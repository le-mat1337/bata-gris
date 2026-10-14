import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { careInviteReturn } from "@/lib/care/contracts"

/** Cierra la sesión y redirige a /login. Solo POST (evita logout por GET prefetch). */
export async function POST(request: Request) {
  const data = await request.formData().catch(() => null)
  const next = careInviteReturn(data?.get("next"))
  const supabase = await createClient()
  await supabase.auth.signOut()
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
