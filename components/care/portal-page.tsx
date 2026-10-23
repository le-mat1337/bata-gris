import { CarePortal, type CareScreen } from "./portal"
export function CarePortalPage({ circleId, noticeId, screen, startNew }: { circleId?: string; noticeId?: string; screen?: CareScreen; startNew?: boolean }) {
  return <CarePortal key={`${screen ?? "inicio"}:${circleId ?? "yo"}`} circleId={circleId} noticeId={noticeId} screen={screen} startNew={startNew} />
}
