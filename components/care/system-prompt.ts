// Android draws permission prompts (notifications, microphone) over the page and fires blur,
// focus and visibilitychange around them. Treating that as "left the app" hid the portal and
// cancelled the very activation or dictation that asked for permission (HAL-17/21). While a prompt
// is open, and briefly after it, those events are ignored. The window is bounded so a prompt left
// open while the user really switches apps cannot keep the view exposed indefinitely.
export const SYSTEM_PROMPT_END = "care-system-prompt-end"
const LIMIT = 60_000, SETTLE = 1500
let open = 0, since = 0, settle = 0
export function systemPromptActive() {
  const now = Date.now()
  return (open > 0 && now - since < LIMIT) || now < settle
}
// `ask` runs synchronously inside the call, so a permission request keeps its click gesture.
export async function withSystemPrompt<T>(ask: () => Promise<T>): Promise<T> {
  if (open++ === 0) since = Date.now()
  try {
    return await ask()
  } finally {
    open--
    settle = Date.now() + SETTLE
    setTimeout(() => window.dispatchEvent(new Event(SYSTEM_PROMPT_END)), SETTLE)
  }
}
