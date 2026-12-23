import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

import { DRIVER_COOKIE, verifyDriverSession } from "@/lib/driver-session"
import { hasOfficeSession } from "@/lib/office-session"

export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeRedirect />
    </Suspense>
  )
}

async function HomeRedirect() {
  await connection()
  const driver = (await cookies()).get(DRIVER_COOKIE)?.value
  if ((await verifyDriverSession(driver)) && !(await hasOfficeSession())) {
    redirect("/driver")
  }
  redirect("/office/login")
  return null
}
