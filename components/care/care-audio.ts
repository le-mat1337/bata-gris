// One audio owner in this tab. No browser speech recognition or implicit commands.
let active: { token: symbol; stop: () => void } | null = null
export function stopCareAudio() { const old = active; active = null; old?.stop() }
export function claimCareAudio(stop: () => void) {
  stopCareAudio()
  const token = Symbol("care-audio")
  active = { token, stop }
  return () => { if (active?.token === token) active = null }
}
