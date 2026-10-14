// Dependency-injected orchestration: Auth and Postgres cannot commit atomically.
// Never delete accounts, change existing credentials during signup, or reopen resets.
type AuthFailure = { status?: number } | null
type ResetInfo = { id: string; userId: string }
export async function provisionCareAccount(deps: {
  create: () => Promise<{ id: string | null; error: AuthFailure }>
  accept: (userId: string) => Promise<boolean>
}): Promise<"accepted" | "login_required"> {
  try {
    const created = await deps.create()
    if (created.error || !created.id) return "login_required"
    return (await deps.accept(created.id)) ? "accepted" : "login_required"
  } catch {
    return "login_required"
  }
}
export async function consumeCareReset(deps: {
  info: () => Promise<ResetInfo | null>
  enabled: (id: string) => Promise<boolean>
  claim: () => Promise<ResetInfo | null>
  update: (id: string) => Promise<{ error: AuthFailure }>
  finish: (id: string, outcome: "used" | "failed") => Promise<boolean>
}): Promise<"used" | "unavailable" | "failed" | "uncertain"> {
  let claimed: ResetInfo | null = null
  try {
    const info = await deps.info()
    if (!info || !(await deps.enabled(info.userId))) return "unavailable"
    claimed = await deps.claim()
    if (!claimed) return "unavailable"
    const { error } = await deps.update(claimed.userId)
    if (error) {
      if (error.status && error.status >= 400 && error.status < 500) {
        return (await deps.finish(claimed.id, "failed")) ? "failed" : "uncertain"
      }
      return "uncertain"
    }
    return (await deps.finish(claimed.id, "used")) ? "used" : "uncertain"
  } catch {
    return "uncertain"
  }
}
