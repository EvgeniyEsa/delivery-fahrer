import { redirect } from "next/navigation"
import { connection } from "next/server"

import { currentOfficeDriver, listOfficeDrivers } from "@/lib/office-drivers"

export default async function DriverStatsRedirect() {
  await connection()
  const driver = currentOfficeDriver(await listOfficeDrivers())
  redirect(`/drivers/${driver.id}/stats`)
}
