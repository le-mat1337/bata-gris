"use client"
import { useEffect, useState } from "react"
import { stopLocalDevice, setLocalDevice } from "./reminder-device"
import { stopCareAudio } from "./care-audio"
import { LogoutError } from "@/components/auth/logout-error"
// All explicit /logout forms, including medical roles, stop this installation.
// No browser subscription is created here and no permission is requested.
export function ReminderSession() {
  const [error,setError]=useState("")
  // Salida del lado médico: pantalla con marca (mockup 02). El cuidado conserva su aviso hasta L6.
  const [staffError,setStaffError]=useState<{localStopped:boolean}|null>(null)
  useEffect(()=>{
    const submit=async(event:SubmitEvent)=>{
      const form=event.target
      if(!(form instanceof HTMLFormElement) || new URL(form.action).pathname!=="/logout")return
      event.preventDefault()
      const care=new FormData(form).get("care")==="1"||new FormData(form).has("next")
      stopCareAudio();setError("");setStaffError(null)
      let local=true
      try {await stopLocalDevice()}catch{local=false}
      try {
        const response=await fetch("/logout",{method:"POST",body:new FormData(form),cache:"no-store",signal:AbortSignal.timeout(15000)})
        if(!response.ok)throw Error()
        window.location.replace(response.url)
      }catch{
        if(!care){setStaffError({localStopped:local});return}
        setError(`${local?"Se detuvieron los avisos en este navegador.":"No pudimos comprobar la desactivación local."} No se comprobó la baja remota ni el cierre de sesión. Reintentá con conexión. Los avisos ya en tránsito podrían aparecer.`)
      }
    }
    const login=()=>{ if(window.location.pathname==="/login")void setLocalDevice(null).catch(()=>{}) }
    login();document.addEventListener("submit",submit,true)
    return()=>document.removeEventListener("submit",submit,true)
  },[])
  if(staffError)return <LogoutError localStopped={staffError.localStopped} onClose={()=>setStaffError(null)}/>
  return error?<div role="alert" className="care-logout-error"><p>{error}</p><form action="/logout" method="post"><input type="hidden" name="care" value="1"/><button type="submit">Reintentar cierre de sesión</button></form></div>:null
}
