// Plataforma e instalación (CU-13). Puras para poder probarlas sin navegador; las `current*` leen el navegador.

export type InstallMode = "none" | "native" | "ios"

/** iPhone, iPod o iPad, incluido el iPad que se presenta como Mac (MacIntel con pantalla táctil). */
export function isIos(ua: string, platform: string, maxTouchPoints: number): boolean {
  return /iPad|iPhone|iPod/.test(ua) || (platform === "MacIntel" && maxTouchPoints > 1)
}

/** Ya abierta como app: nada. Si el navegador ofreció instalar: su diálogo. En iPhone o iPad: los pasos de Safari. */
export function installMode(s: { standalone: boolean; canPrompt: boolean; ios: boolean }): InstallMode {
  if (s.standalone) return "none"
  if (s.canPrompt) return "native"
  return s.ios ? "ios" : "none"
}

export function currentIsIos(): boolean {
  if (typeof navigator === "undefined") return false
  return isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)
}

export function currentIsStandalone(): boolean {
  if (typeof window === "undefined") return false
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}
