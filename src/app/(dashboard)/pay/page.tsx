import { redirect } from "next/navigation"
import { connection } from "next/server"

import { currentOfficeDriver, driverPayPath, listOfficeDrivers } from "@/lib/office-drivers"

export default async function PayRedirect({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>
}) {
  await connection()
  const driver = currentOfficeDriver(await listOfficeDrivers())
  const { error } = await searchParams
  const query = typeof error === "string" && error ? `?error=${encodeURIComponent(error)}` : ""
  redirect(`${driverPayPath(driver.id)}${query}`)
}
