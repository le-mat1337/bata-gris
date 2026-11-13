"use client"
import { useEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { careDateTime, sentence } from "@/lib/care/datetime"
import { formatDay } from "@/lib/i18n/format"
import { zoneLabel } from "./proto/habit-confirm"
import { z } from "zod"
import { useCareIO } from "./use-care-io"
import { carePatientSummarySchema } from "@/lib/care/contracts"
import { occasionSchema, occasionState } from "@/lib/care/follow-up"
import { instructionRevisionSchema } from "@/lib/care/instructions"
import { isReminderReason, isReminderState } from "@/lib/care/reminders"
import { useCareLocale } from "./assistance-provider"
import Link from "next/link"
import { ArrowLeft, Bell, SlidersHorizontal } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { InstructionSummary, instructionLabel } from "./instruction-summary"
import { useFollow } from "./proto/use-follow"
import { OccasionRow, occasionLabel } from "./sections/today"
import { lugarDe } from "@/lib/care/personal"
const openingSchema=z.object({patient:carePatientSummarySchema,scheduleId:z.string().uuid(),date:z.string(),key:z.string(),occasion:occasionSchema.nullable(),source:instructionRevisionSchema,noticeAt:z.string().datetime({offset:true}),expiresAt:z.string().datetime({offset:true}),zone:z.string(),state:z.string(),reason:z.string().nullable()}).strict()
// Aviso abierto como pantalla propia (mockup 16): qué recuerda, para quién y cuándo; registrar pide
// confirmar la ocasión y abrir el aviso no registra nada (CU-06).
export function ReminderOpening({id,patient,enabled,onDenied}:{id:string;patient:CarePatientSummary;enabled:boolean;onDenied:()=>void}) {
  const follow=useFollow(patient,enabled,onDenied)
  const locale=useCareLocale(),ui=useLocale(),t=useTranslations("careReminders"),tToday=useTranslations("careToday"),ti=useTranslations("careInstructions"),td=useTranslations("careDeliveries"),tw=useTranslations("careWellbeing")
  const io=useCareIO(`/api/care/reminders/${id}`,enabled,onDenied)
  const [data,setData]=useState<z.infer<typeof openingSchema>|null>(null),[error,setError]=useState("")
  // Opened from a notification: focus the heading once (HAL-C09).
  const heading=useRef<HTMLHeadingElement>(null),shown=useRef<string|null>(null)
  useEffect(()=>{
    if((!data&&!error)||shown.current===id)return
    shown.current=id
    // Es una pantalla propia: el título ya está arriba, solo recibe el foco.
    heading.current?.focus({preventScroll:true})
  },[data,error,id])
  useEffect(()=>{
    let active=true
    const read=async()=>{try{const d=openingSchema.parse(await io("",{}));if(active){setData(d);setError("")}}catch{if(active){setData(null);setError(t("opening.loadError"))}}}
    if(enabled)void read()
    const timer=setInterval(()=>{if(enabled)void read()},15000)
    return()=>{active=false;clearInterval(timer)}
  },[enabled,io,t])
  const habit=data?follow.habits?.find(h=>h.schedule.id===data.scheduleId):undefined
  const occasion=habit?.today.find(o=>o.key===data?.key)
  const name=data?instructionLabel(data.source.content,data.source.professionalSource,ti,td):""
  const hour=data?careDateTime(data.noticeAt,data.zone,locale).split(/,\s*/).pop():""
  const followHref=data?`/cuidado/${data.patient.circleId}/habitos?schedule=${data.scheduleId}&date=${data.date}&occasion=${encodeURIComponent(data.key)}#seguimiento`:"#"
  return <div className="space-y-5">
    <div className="space-y-1">
      <Link href={`/cuidado/${patient.circleId}`} className="cuidado-btn-ghost -ml-3 text-[0.9375rem]"><ArrowLeft className="h-5 w-5" aria-hidden="true"/>{t("opening.back",{name:patient.name.split(/\s+/)[0]})}</Link>
      <h1 ref={heading} tabIndex={-1} className="cuidado-title text-[1.75rem] leading-tight focus:outline-none lg:text-[2rem]">{t("opening.title")}</h1>
      <p className="text-care-muted">{patient.name} · {lugarDe(patient,tw)}</p>
    </div>
    {error&&<p role="alert" className="rounded-2xl bg-care-danger-soft p-4">{error}</p>}
    {!data&&!error&&<p role="status" className="text-care-muted">{t("opening.checking")}</p>}
    {data&&<section className="cuidado-card space-y-3 p-5" aria-label={t("opening.aria")}>
      <p className="flex items-center gap-2 font-medium text-care-purple-ink"><Bell className="h-5 w-5" aria-hidden="true"/>{t("opening.noticeAt",{hour:hour??""})}</p>
      <h2 className="care-literal text-[1.375rem] font-medium">{name}</h2>
      <p className="text-care-muted">{formatDay(ui,data.date)}{data.occasion?` · ${occasionLabel(data.occasion,tToday,ti)}`:""} · {t("zoneTime",{zone:zoneLabel(data.zone,ti)})}</p>
      <p className="text-[0.9375rem]">{t("opening.status",{time:sentence(data.occasion?.at?careDateTime(data.occasion.at,data.zone,locale):t("opening.noTime")),state:isReminderState(data.state)?t(`states.${data.state}`):data.state,reason:isReminderReason(data.reason)?sentence(t(`reasons.${data.reason}`)):""})}</p>
      {data.occasion&&<p className="font-medium">{occasionState(data.occasion,data.zone,new Date(),ti)}</p>}
      {habit&&occasion?<ul className="divide-y divide-care-line border-y border-care-line"><OccasionRow habit={habit} occasion={occasion} name={name} follow={follow} enabled={enabled}/></ul>:null}
      <Link className="cuidado-btn-outline w-full" href={followHref}><Bell className="h-5 w-5" aria-hidden="true"/>{t("opening.viewInHabits")}</Link>
      <details><summary className="flex min-h-11 cursor-pointer items-center text-[0.9375rem]">{t("opening.plan")}</summary><InstructionSummary content={data.source.content} revision={data.source}/></details>
    </section>}
    <p className="text-[0.9375rem] text-care-muted">{t("opening.disclaimer")}</p>
    <Link href={`/cuidado/${patient.circleId}/avisos`} className="cuidado-btn-ghost -ml-3 text-[0.9375rem]"><SlidersHorizontal className="h-5 w-5" aria-hidden="true"/>{t("opening.adjust")}</Link>
  </div>
}
