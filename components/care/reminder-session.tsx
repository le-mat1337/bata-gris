"use client"
import { useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { stopLocalDevice, setLocalDevice } from "./reminder-device"
import { stopCareAudio } from "./care-audio"
import { LogoutError } from "@/components/auth/logout-error"
// All explicit /logout forms, including medical roles, stop this installation.
// No browser subscription is created here and no permission is requested.
// Montado en el layout raíz (área «root», que solo recibe «common»): sus textos viven en common.reminderSession.
export function ReminderSession() {
  const t=useTranslations("common.reminderSession")
  const [error,setError]=useState<{local:boolean}|null>(null)
  // Salida del lado médico: pantalla con marca (mockup 02). El cuidado muestra su aviso con su estilo (mockup 14).
  const [staffError,setStaffError]=useState<{localStopped:boolean}|null>(null)
  useEffect(()=>{
    const submit=async(event:SubmitEvent)=>{
      const form=event.target
      if(!(form instanceof HTMLFormElement) || new URL(form.action).pathname!=="/logout")return
      event.preventDefault()
      const care=new FormData(form).get("care")==="1"||new FormData(form).has("next")
      stopCareAudio();setError(null);setStaffError(null)
      let local=true
      try {await stopLocalDevice()}catch{local=false}
      try {
        const response=await fetch("/logout",{method:"POST",body:new FormData(form),cache:"no-store",signal:AbortSignal.timeout(15000)})
        if(!response.ok)throw Error()
        window.location.replace(response.url)
      }catch{
        if(!care){setStaffError({localStopped:local});return}
        setError({local})
      }
    }
    const login=()=>{ if(window.location.pathname==="/login")void setLocalDevice(null).catch(()=>{}) }
    login();document.addEventListener("submit",submit,true)
    return()=>document.removeEventListener("submit",submit,true)
  },[])
  if(staffError)return <LogoutError localStopped={staffError.localStopped} onClose={()=>setStaffError(null)}/>
  return error?<div role="alert" className="cuidado-font fixed inset-x-3 bottom-3 z-[80] mx-auto max-w-[560px] space-y-3 rounded-2xl border border-care-danger-ink/40 bg-care-surface p-5 shadow-[0_8px_24px_rgba(33,26,46,.18)]"><p className="font-medium">{t("title")}</p><p className="text-[0.9375rem] text-care-muted">{t("error",{local:error.local?"yes":"no"})}</p><form action="/logout" method="post"><input type="hidden" name="care" value="1"/><button type="submit" className="cuidado-btn-outline w-full">{t("retry")}</button></form></div>:null
}
