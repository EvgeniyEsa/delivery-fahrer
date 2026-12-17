export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  if (process.env.NODE_ENV !== "production") return
  if (process.env.NEXT_PHASE === "phase-production-build") return
  const { startBakeryOrderMail } = await import("@/lib/bakery-order-mail")
  startBakeryOrderMail()
  const { startAmazonForward } = await import("@/lib/amazon-forward")
  startAmazonForward()
  try {
    const { reclassifyRemainderRows } = await import("@/lib/printen-ledger")
    const moved = await reclassifyRemainderRows()
    if (moved.changed > 0) console.log("[ledger] remainder rows moved out of purchases", moved.changed)
  } catch (error) {
    console.error("[ledger] remainder reclassify", error instanceof Error ? error.message : "failed")
  }
}
