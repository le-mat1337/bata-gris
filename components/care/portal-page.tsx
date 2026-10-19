import { createClient } from "@/lib/supabase/server"
import { accountDestinations } from "@/lib/care/destination"
import { CarePortal, type CareScreen } from "./portal"
export async function CarePortalPage({ circleId, noticeId, screen, startNew }: { circleId?: string; noticeId?: string; screen?: CareScreen; startNew?: boolean }) {
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  let work: string | null = null
  try {
    if (user) work = (await accountDestinations(client, user)).work
  } catch {
    /* Read errors are independently exposed by the portal, never an empty patient list. */
  }
  return <CarePortal key={`${screen ?? "inicio"}:${circleId ?? "yo"}`} circleId={circleId} work={work} noticeId={noticeId} screen={screen} startNew={startNew} />
}
