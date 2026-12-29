"use client"

import { useState } from "react"
import { startRegistration } from "@simplewebauthn/browser"

import {
  beginOfficeFingerprintRegister,
  finishOfficeFingerprintRegister,
} from "@/app/office/actions"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "cn"

export function OfficeFingerprintForm({ afterLogin = "/dashboard" }: { afterLogin?: string }) {
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")}
        disabled={pending}
        onClick={() => {
          setError("")
          setPending(true)
          void addFingerprint(afterLogin)
            .then((message) => {
              if (message) setError(message)
            })
            .finally(() => setPending(false))
        }}
      >
        {pending ? "Ждём отпечаток…" : "Добавить отпечаток"}
      </button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <a
        href={afterLogin}
        className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-12 w-full text-base")}
      >
        Позже
      </a>
    </div>
  )
}

async function addFingerprint(afterLogin: string) {
  const started = await beginOfficeFingerprintRegister()
  if (!started.ok) return started.error
  try {
    const credential = await startRegistration({ optionsJSON: started.options })
    const finished = await finishOfficeFingerprintRegister(credential)
    if (!finished.ok) return finished.error
    window.location.assign(afterLogin)
    return ""
  } catch {
    return "Телефон не подтвердил отпечаток."
  }
}
