import type { Metadata } from "next"
import { Suspense } from "react"

import { DashboardChart } from "@/components/dashboard-chart"
import { LiveOrderSync } from "@/components/live-order-sync"
import { Skeleton } from "@/components/ui/skeleton"

export const metadata: Metadata = {
  title: "Dashboard",
}

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-6">
      <LiveOrderSync />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <DashboardChart />
      </Suspense>
    </div>
  )
}
