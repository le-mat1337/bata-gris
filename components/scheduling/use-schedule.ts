"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import type { ScheduleData } from "@/lib/scheduling/contracts"
import { useWorkProtection } from "@/components/consultations/work-protection"
import type { Command } from "./schedule-utils"
export function useSchedule(
  initial: ScheduleData,
  day: string,
  days: number,
  onSaved: (kind: string) => void,
) {
  const router = useRouter()
  const t = useTranslations("schedule.feedback")
  const [snapshot, setSnapshot] = useState({ data: initial, key: "" })
  const [offline, setOffline] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const serial = useRef({ number: 0 })
  const lock = useRef(false)
  const pending = useRef<{
    operationId: string
    kind: string
    data: Record<string, unknown>
  } | null>(null)
  const key = `${day}:${days}`
  const reload = useCallback(async () => {
    const current = ++serial.current.number
    try {
      const response = await fetch(`/api/scheduling?day=${day}&days=${days}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.error)
      if (current === serial.current.number) {
        setSnapshot({ data: result, key: `${day}:${days}` })
        setOffline(false)
      }
    } catch {
      if (current === serial.current.number) setOffline(true)
    }
  }, [day, days])
  useEffect(() => {
    const sequence = serial.current
    const initialLoad = setTimeout(() => void reload(), 0)
    const tick = () => {
      if (document.visibilityState === "visible") void reload()
    }
    const timer = setInterval(tick, 5000)
    window.addEventListener("focus", tick)
    document.addEventListener("visibilitychange", tick)
    return () => {
      sequence.number++
      clearTimeout(initialLoad)
      clearInterval(timer)
      window.removeEventListener("focus", tick)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [reload])
  useWorkProtection(busy || uncertain)
  const command: Command = async (kind, body) => {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setError("")
    setNotice("")
    pending.current ??= { operationId: crypto.randomUUID(), kind, data: body }
    try {
      const response = await fetch("/api/scheduling", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pending.current),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok) {
        if (response.status < 500) {
          pending.current = null
          setUncertain(false)
        }
        throw Error(result.error || t("saveFailed"))
      }
      const completed = pending.current
      pending.current = null
      setUncertain(false)
      setNotice(t("saved"))
      onSaved(completed.kind)
      await reload()
      if (
        completed.kind === "status" &&
        completed.data.state === "in_progress" &&
        result.appointment?.consultation_id
      )
        router.push(`/consultations/${result.appointment.consultation_id}`)
      return true
    } catch (error) {
      setUncertain(!!pending.current)
      setError(
        pending.current
          ? t("saveUnverified")
          : error instanceof Error
            ? error.message
            : t("saveFailed"),
      )
      await reload()
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return {
    data: snapshot.data,
    loaded: snapshot.key === key,
    offline,
    error,
    notice,
    busy,
    uncertain,
    command,
    reload,
    retry: () => pending.current && command(pending.current.kind, pending.current.data),
  }
}
