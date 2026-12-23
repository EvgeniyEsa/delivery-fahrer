"use client"

import { Camera } from "lucide-react"
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"

import { useDriverPhrase } from "@/components/driver-prefs"
import { readMeterStartText, writeMeterStartText } from "@/components/driver-morning"
import { buttonVariants } from "@/components/ui/button"
import {
  dayIsSettled,
  flushSettledDays,
  heldSummaryDay,
  holdSummary,
  releaseSummary,
  rememberFuelShot,
  rememberSettled,
} from "@/lib/driver-day-device"
import { summaryStaysOpen } from "@/lib/driver-summary"
import { clearOfflineCache } from "@/lib/tour-device"
import {
  METER_MAX,
  USE_MAX,
  bonusesOn,
  driveMinutes,
  formatDriveSpan,
  formatMeasure,
  formatPayEuro,
  fuelEuroFor,
  litersFor,
  measureFromText,
  meterKm,
  wearEuroFor,
  moneyBonusTotal,
  perDelivery,
  tourCost,
  wageFor,
  type DriverDayPay,
  type ShiftClose,
} from "@/lib/driver-pay-math"
import { spanStamps } from "@/lib/driver-time"
import type { DriverHome } from "@/lib/driver-home"
import { homeArrived, homeCardAction, homePromptOpen, showHomeLeg } from "@/lib/home-leg"
import { readAcknowledged, readDeliveries } from "@/lib/tour-device"
import { goButtonClass } from "@/components/map-go"
import { openMaps } from "@/lib/tour-leg"
import { cn } from "cn"

type CheerStop = { id: string; done: boolean; deliveredAt: string | null }

type FinishState = {
  quiet: boolean
  summary: ReactNode
  fireworks: ReactNode
  showHome: boolean
  scrollHome: boolean
  homeMeters: number | null
  homeAction: "go" | "photo" | "readings"
  takeMeterPhoto: () => void
  confirmHome: () => void
  canConfirmHome: boolean
  meterUrl: string | null
  meterLow: string | null
  fuelNeed: string | null
  startText: string
  endText: string
  useText: string
  onStart: (value: string) => void
  onEnd: (value: string) => void
  onUse: (value: string) => void
  homePrompt: boolean
  closeHome: () => void
}

const FinishContext = createContext<FinishState | null>(null)

let openMeterCamera: (() => void) | null = null

export function requestMeterCamera() {
  openMeterCamera?.()
}

export function DriverFinishProvider({
  day,
  review = false,
  stops,
  tips,
  pay,
  basketCharge,
  home,
  startedAt = null,
  untilAt = null,
  children,
}: {
  day: string
  review?: boolean
  stops: CheerStop[]
  tips: number
  pay: DriverDayPay
  basketCharge: number
  home: DriverHome
  startedAt?: string | null
  untilAt?: string | null
  children: ReactNode
}) {
  const { t } = useDriverPhrase()
  const [mounted, setMounted] = useState(false)
  const [localAt, setLocalAt] = useState<Record<string, string>>({})
  const [settled, setSettled] = useState(pay.settled != null)
  const [fireworks, setFireworks] = useState(false)
  const [homeMeters, setHomeMeters] = useState<number | null>(null)
  const [acked, setAcked] = useState<ReadonlySet<string>>(new Set())
  const [kept, setKept] = useState(false)
  const [startText, setStartText] = useState("")
  const [endText, setEndText] = useState("")
  const [useText, setUseText] = useState("")
  const [shotUrl, setShotUrl] = useState<string | null>(null)
  const [meterUrl, setMeterUrl] = useState<string | null>(null)
  const [homeDismissed, setHomeDismissed] = useState(false)
  const [seenDay, setSeenDay] = useState(day)
  if (seenDay !== day) {
    setSeenDay(day)
    setHomeMeters(null)
    setKept(false)
    setStartText("")
    setEndText("")
    setUseText("")
  }
  const shotBlob = useRef<Blob | null>(null)
  const meterBlob = useRef<Blob | null>(null)
  const meterInput = useRef<HTMLInputElement>(null)
  const closeRef = useRef<ShiftClose>({
    minutes: 0,
    earned: 0,
    km: null,
    per100: null,
    deliveries: 0,
    tips: 0,
    meterStart: null,
    meterEnd: null,
  })
  const closeBlob = useRef<Blob | null>(null)

  useEffect(() => {
    setMounted(true)
    setStartText(readMeterStartText(day))
    setSettled(pay.settled != null || dayIsSettled(day))
    setHomeDismissed(homePromptDismissed(day))
    setKept(summaryStaysOpen(heldSummaryDay(), day))
    setFireworks(false)
    void flushSettledDays()
    function sync() {
      const rows = readDeliveries(day)
      const next: Record<string, string> = {}
      for (const [id, row] of Object.entries(rows)) next[id] = row.at
      setLocalAt(next)
      setAcked(readAcknowledged(day))
    }
    sync()
    window.addEventListener("tour-queue", sync)
    window.addEventListener("focus", sync)
    return () => {
      window.removeEventListener("tour-queue", sync)
      window.removeEventListener("focus", sync)
    }
  }, [day, pay.settled])

  useEffect(() => {
    openMeterCamera = () => meterInput.current?.click()
    return () => {
      openMeterCamera = null
    }
  }, [])

  useEffect(() => {
    function goHome() {
      document.querySelector("[data-home-leg]")?.scrollIntoView({ behavior: "smooth", block: "center" })
    }
    window.addEventListener("driver-go-home", goHome)
    return () => window.removeEventListener("driver-go-home", goHome)
  }, [])

  useEffect(() => {
    shotBlob.current = null
    meterBlob.current = null
    setShotUrl((current) => {
      if (current) URL.revokeObjectURL(current)
      return null
    })
    setMeterUrl((current) => {
      if (current) URL.revokeObjectURL(current)
      return null
    })
  }, [day])

  const customers = stops.filter((stop) => !stop.id.startsWith("pick:"))
  const finished =
    customers.length > 0 &&
    customers.every((stop) => stop.done || Boolean(localAt[stop.id]) || acked.has(stop.id))
  const photoMissing = Boolean(pay.settled && !pay.settled.photo)
  const showHome =
    mounted &&
    !fireworks &&
    showHomeLeg({ address: home.address, settled, liveDay: !review })
  const quiet = !review && mounted && finished && settled && !photoMissing && !fireworks && !kept
  const times = spanStamps(
    stops.flatMap((stop) => {
      const at = localAt[stop.id] || stop.deliveredAt
      return at ? [at] : []
    }),
    { at: startedAt, until: untilAt },
  )
  const minutes = driveMinutes(times)
  const wage = wageFor(minutes, pay.hourlyRate)
  const dayBonuses = bonusesOn(pay, day)
  const money = moneyBonusTotal(dayBonuses)
  const earned = Math.max(0, Math.round(((wage ?? 0) + tips + money - basketCharge) * 100) / 100)
  const gifts = dayBonuses.filter((bonus) => bonus.kind !== "money")
  const showSummary =
    !review &&
    mounted &&
    finished &&
    !fireworks &&
    !kept &&
    photoMissing
  const showKept = !review && mounted && kept && !fireworks
  const deliveries = customers.length
  const meterStart = measureFromText(startText, METER_MAX)
  const meterEnd = measureFromText(endText, METER_MAX)
  const km = meterKm(meterStart, meterEnd)
  const meterLow = meterStart != null && meterEnd != null && meterEnd < meterStart
  const per100 = measureFromText(useText, USE_MAX)
  const liters = km != null && per100 != null ? litersFor(km, per100) : null
  const fuelEuro = liters == null ? null : fuelEuroFor(liters, pay.fuelPrice)
  const cost = tourCost(wage, fuelEuro)
  const each = perDelivery(cost, deliveries)
  const wearEuro = wearEuroFor(km, pay.wearRate)
  const canClose = meterUrl != null && km != null && per100 != null

  useEffect(() => {
    if (review || !finished || settled) return
    if (home.latitude == null || home.longitude == null || !navigator.geolocation) {
      setHomeMeters(null)
      return
    }
    const latitude = home.latitude
    const longitude = home.longitude
    const options: PositionOptions = { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
    const apply = (position: GeolocationPosition) => {
      setHomeMeters(distanceKm(position.coords.latitude, position.coords.longitude, latitude, longitude) * 1000)
    }
    const fail = () => {
      // The home card keeps Go until a location fix arrives.
    }
    let watch = 0
    const start = () => {
      if (watch) return
      watch = navigator.geolocation.watchPosition(apply, fail, options)
    }
    const stop = () => {
      if (!watch) return
      navigator.geolocation.clearWatch(watch)
      watch = 0
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") start()
      else stop()
    }
    if (document.visibilityState === "visible") start()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      stop()
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [review, finished, settled, home.latitude, home.longitude])

  async function onMeter(file: File) {
    const blob = await compressPhoto(file)
    meterBlob.current = blob
    setMeterUrl((current) => {
      if (current) URL.revokeObjectURL(current)
      return URL.createObjectURL(blob)
    })
  }

  function finish() {
    if (km == null || per100 == null || !meterBlob.current) return
    closeRef.current = { minutes, earned, km, per100, deliveries, tips, meterStart, meterEnd }
    closeBlob.current = shotBlob.current ?? meterBlob.current
    setFireworks(true)
  }

  function afterFireworks() {
    const row = closeRef.current
    const blob = closeBlob.current
    rememberSettled(day, row)
    holdSummary(day)
    setSettled(true)
    setKept(true)
    setFireworks(false)
    const endShot = meterBlob.current
      ? rememberFuelShot(`end:${day}`, meterBlob.current).catch(() => {})
      : Promise.resolve()
    const queued = blob ? rememberFuelShot(day, blob).catch(() => {}) : Promise.resolve()
    void Promise.all([endShot, queued]).finally(() => {
      void clearOfflineCache()
    })
  }

  function closeSummary() {
    releaseSummary()
    setKept(false)
    void flushSettledDays()
  }

  function closeHomePrompt() {
    rememberHomePromptDismissed(day)
    setHomeDismissed(true)
  }

  const sheet = (reading: boolean) => (
    <Summary
      title={t("wellDone")}
      roadLabel={t("onTheRoad")}
      road={formatDriveSpan(minutes)}
      earnedLabel={t("earnedToday")}
      earned={formatPayEuro(earned)}
      wageLabel={wage == null ? null : t("wageLine")}
      wage={wage == null ? null : formatPayEuro(wage)}
      tipLabel={t("tipLine")}
      tips={formatPayEuro(tips)}
      moneyRows={[
        ...dayBonuses
          .filter((bonus) => bonus.kind === "money" && bonus.amount != null)
          .map((bonus) => ({
            id: bonus.id,
            label: bonus.note || t("bonusMoney"),
            value: formatPayEuro(bonus.amount ?? 0),
          })),
        ...(basketCharge > 0 ? [{ id: "basket", label: t("basketDeduct"), value: formatPayEuro(-basketCharge) }] : []),
      ]}
      rateMissing={pay.hourlyRate == null ? t("rateMissing") : null}
      pointsLabel={t("pointsLine")}
      points={pay.points}
      gifts={gifts.map((bonus) => ({
        id: bonus.id,
        label: bonus.kind === "massage" ? t("bonusMassage") : t("bonusCar"),
        note: bonus.note,
      }))}
      reading={reading}
      doneLabel={reading ? t("homeClose") : t("confirmShift")}
      onDone={reading ? closeSummary : finish}
      canClose={reading || canClose}
      shotUrl={shotUrl}
      meterUrl={meterUrl}
      onMeter={(file) => void onMeter(file)}
      meterLabel={t("meterPhoto")}
      photoHint={t("shiftPhotoHint")}
      startLabel={t("meterStartLabel")}
      startText={startText}
      onStart={(value) => {
        setStartText(value)
        writeMeterStartText(day, value)
      }}
      endLabel={t("meterEndLabel")}
      endText={endText}
      onEnd={setEndText}
      kmLabel={t("kmToday")}
      kmValue={km == null ? null : formatMeasure(km)}
      meterLow={meterLow ? t("meterLow") : null}
      wearLabel={t("wearLine")}
      wearValue={wearEuro == null ? "—" : formatPayEuro(wearEuro)}
      wearMissing={pay.wearRate == null ? t("wearMissing") : null}
      hoursLabel={t("wearHours")}
      useLabel={t("consumption")}
      useText={useText}
      onUse={setUseText}
      litersLabel={liters == null ? null : t("litersLine")}
      liters={liters == null ? null : `${formatMeasure(liters)} l`}
      fuelLabel={fuelEuro == null ? null : t("fuelCost")}
      fuel={fuelEuro == null ? null : formatPayEuro(fuelEuro)}
      costLabel={cost == null ? null : t("tourCost")}
      cost={cost == null ? null : formatPayEuro(cost)}
      eachLabel={each == null ? null : t("perDelivery")}
      each={each == null ? null : formatPayEuro(each)}
      fuelMissing={pay.fuelPrice == null ? t("fuelPriceMissing") : null}
      fuelNeed={canClose ? null : t("fuelNeed")}
    />
  )

  return (
    <FinishContext.Provider
      value={{
        quiet,
        showHome,
        scrollHome: finished && showHome && !homePromptOpen({ showHome, finished, dismissed: homeDismissed }),
        homePrompt: homePromptOpen({ showHome, finished, dismissed: homeDismissed }),
        closeHome: closeHomePrompt,
        homeMeters,
        homeAction: homeCardAction({ arrived: homeArrived(homeMeters), hasPhoto: meterUrl != null }),
        takeMeterPhoto: () => openMeterCamera?.(),
        confirmHome: finish,
        canConfirmHome: canClose,
        meterUrl,
        meterLow: meterLow ? t("meterLow") : null,
        fuelNeed: canClose ? null : t("fuelNeed"),
        startText,
        endText,
        useText,
        onStart: (value: string) => {
          setStartText(value)
          writeMeterStartText(day, value)
        },
        onEnd: setEndText,
        onUse: setUseText,
        summary:
          mounted && (showSummary || showKept)
            ? createPortal(sheet(!showSummary), document.body)
            : null,
        fireworks: fireworks ? <Fireworks onDone={afterFireworks} /> : null,
      }}
    >
      {children}
      <HomePrompt home={home} />
      <input
        ref={meterInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void onMeter(file)
        }}
      />
    </FinishContext.Provider>
  )
}

function homeDestination(home: DriverHome) {
  if (home.latitude != null && home.longitude != null) return `${home.latitude},${home.longitude}`
  return home.address.trim()
}

export function HomeLeg({ home, place }: { home: DriverHome; place: number }) {
  const finish = useContext(FinishContext)
  const card = useRef<HTMLElement>(null)
  const visible = Boolean(finish?.showHome && home.address)
  useEffect(() => {
    if (!visible || !finish?.scrollHome) return
    card.current?.scrollIntoView({ behavior: "smooth", block: "center" })
  }, [visible, finish?.scrollHome])
  if (!visible || !finish) return null
  return (
    <section ref={card} data-home-leg="" data-driver-chrome="" className="flex gap-3 rounded-2xl bg-card px-4 py-4 ring-2 ring-blue-700">
      <span className="w-6 shrink-0 pt-1 text-sm tabular-nums text-muted-foreground">{place}</span>
      <HomePanel home={home} />
    </section>
  )
}

function HomePrompt({ home }: { home: DriverHome }) {
  const finish = useContext(FinishContext)
  const { t } = useDriverPhrase()
  if (!finish?.homePrompt || typeof document === "undefined") return null
  return createPortal(
    <div className="fixed inset-0 z-[66] flex items-end justify-center bg-black/50 px-3 py-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="home-prompt-title"
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-card p-5 text-card-foreground shadow-lg"
      >
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4 text-base")}
            onClick={finish.closeHome}
          >
            {t("homeClose")}
          </button>
        </div>
        <HomePanel home={home} titleId="home-prompt-title" />
      </div>
    </div>,
    document.body,
  )
}

function HomePanel({ home, titleId }: { home: DriverHome; titleId?: string }) {
  const finish = useContext(FinishContext)
  const { t } = useDriverPhrase()
  if (!finish) return null
  const destination = homeDestination(home)
  const action = finish.homeAction
  return (
    <div className="min-w-0 flex-1">
      <p id={titleId} className="text-sm text-muted-foreground">{t("homeNext")}</p>
      <p className="mt-1 text-xl font-semibold">{home.name || t("home")}</p>
      <p className="mt-1 text-base">{home.address}</p>
      <p data-home-distance="" className="mt-2 text-sm font-medium">
        {finish.homeMeters == null
          ? t("stopDistanceUnknown")
          : t("stopDistance", { meters: Math.round(finish.homeMeters) })}
      </p>
      {action === "go" ? (
        <button
          type="button"
          data-go=""
          className={cn(goButtonClass, "mt-3")}
          style={{ WebkitTouchCallout: "none", touchAction: "manipulation", userSelect: "none" }}
          onContextMenu={(event) => event.preventDefault()}
          onClick={() => openMaps(destination)}
        >
          Go
        </button>
      ) : null}
      {action === "photo" ? (
        <button
          type="button"
          className={cn(buttonVariants({ size: "lg" }), "mt-3 h-14 w-full text-base")}
          onClick={finish.takeMeterPhoto}
        >
          <Camera className="size-5" />
          {t("atHome")}
        </button>
      ) : null}
      {action === "readings" ? (
        <div className="mt-3 flex flex-col gap-3">
          {finish.meterUrl ? <img src={finish.meterUrl} alt="" className="max-h-40 w-full rounded-xl object-cover" /> : null}
          <label className="flex flex-col gap-1 text-sm">
            {t("meterStartLabel")}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={finish.startText}
              onChange={(event) => finish.onStart(event.target.value)}
              className="h-12 rounded-xl border bg-background px-3 text-base tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("meterEndLabel")}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={finish.endText}
              onChange={(event) => finish.onEnd(event.target.value)}
              className="h-12 rounded-xl border bg-background px-3 text-base tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("consumption")}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={finish.useText}
              onChange={(event) => finish.onUse(event.target.value)}
              className="h-12 rounded-xl border bg-background px-3 text-base tabular-nums"
            />
          </label>
          {finish.meterLow ? <p className="text-sm text-destructive">{finish.meterLow}</p> : null}
          {finish.fuelNeed ? <p className="text-sm text-muted-foreground">{finish.fuelNeed}</p> : null}
          <button
            type="button"
            className={cn(buttonVariants({ size: "lg" }), "h-14 w-full text-base")}
            disabled={!finish.canConfirmHome}
            onClick={finish.confirmHome}
          >
            {t("confirmShift")}
          </button>
        </div>
      ) : null}
    </div>
  )
}

export function FinishStatus({ children }: { children: ReactNode }) {
  const finish = useContext(FinishContext)
  const { t } = useDriverPhrase()
  if (finish?.quiet) return <p className="text-sm text-muted-foreground">{t("dayClear")}</p>
  return children
}

export function FinishBody({ children }: { children: ReactNode }) {
  const finish = useContext(FinishContext)
  const { t } = useDriverPhrase()
  return (
    <>
      {finish?.quiet ? (
        <div className="rounded-2xl bg-card px-4 py-10 text-center ring-1 ring-foreground/10">
          <p className="text-2xl font-semibold">{t("dayClear")}</p>
          <p className="mt-2 text-base text-muted-foreground">{t("closeApp")}</p>
        </div>
      ) : (
        children
      )}
      {finish?.summary}
      {finish?.fireworks}
    </>
  )
}

function Summary({
  title,
  roadLabel,
  road,
  earnedLabel,
  earned,
  wageLabel,
  wage,
  tipLabel,
  tips,
  moneyRows,
  rateMissing,
  pointsLabel,
  points,
  gifts,
  reading,
  doneLabel,
  onDone,
  canClose,
  shotUrl,
  meterUrl,
  onMeter,
  meterLabel,
  photoHint,
  startLabel,
  startText,
  onStart,
  endLabel,
  endText,
  onEnd,
  kmLabel,
  kmValue,
  meterLow,
  wearLabel,
  wearValue,
  wearMissing,
  hoursLabel,
  useLabel,
  useText,
  onUse,
  litersLabel,
  liters,
  fuelLabel,
  fuel,
  costLabel,
  cost,
  eachLabel,
  each,
  fuelMissing,
  fuelNeed,
}: {
  title: string
  roadLabel: string
  road: string
  earnedLabel: string
  earned: string
  wageLabel: string | null
  wage: string | null
  tipLabel: string
  tips: string
  moneyRows: { id: string; label: string; value: string }[]
  rateMissing: string | null
  pointsLabel: string
  points: number
  gifts: { id: string; label: string; note: string }[]
  reading: boolean
  doneLabel: string
  onDone: () => void
  canClose: boolean
  shotUrl: string | null
  meterUrl: string | null
  onMeter: (file: File) => void
  meterLabel: string
  photoHint: string
  startLabel: string
  startText: string
  onStart: (value: string) => void
  endLabel: string
  endText: string
  onEnd: (value: string) => void
  kmLabel: string
  kmValue: string | null
  meterLow: string | null
  wearLabel: string
  wearValue: string
  wearMissing: string | null
  hoursLabel: string
  useLabel: string
  useText: string
  onUse: (value: string) => void
  litersLabel: string | null
  liters: string | null
  fuelLabel: string | null
  fuel: string | null
  costLabel: string | null
  cost: string | null
  eachLabel: string | null
  each: string | null
  fuelMissing: string | null
  fuelNeed: string | null
}) {
  const meterRef = useRef<HTMLInputElement>(null)
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 px-3 py-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="driver-cheer-title"
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-card p-5 text-card-foreground shadow-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <p id="driver-cheer-title" className="text-2xl font-semibold">
            {title}
          </p>
          {reading ? (
            <button
              type="button"
              className={cn(buttonVariants({ variant: "outline" }), "h-11 shrink-0 px-4 text-base")}
              onClick={onDone}
            >
              {doneLabel}
            </button>
          ) : null}
        </div>
        {reading ? null : (
        <div className="mt-5 border-t pt-4">
          <p className="text-base font-medium">{meterLabel}</p>
          <p className="mt-1 text-sm text-muted-foreground">{photoHint}</p>
          {meterUrl ? <img src={meterUrl} alt="" className="mt-3 max-h-40 w-full rounded-xl object-cover" /> : null}
          {shotUrl ? <img src={shotUrl} alt="" className="mt-3 max-h-40 w-full rounded-xl object-cover" /> : null}
          <input
            ref={meterRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (file) onMeter(file)
            }}
          />
          <button
            type="button"
            className={cn(buttonVariants({ variant: "outline" }), "mt-3 h-12 w-full text-base")}
            onClick={() => meterRef.current?.click()}
          >
            <Camera className="size-5" />
            {meterLabel}
          </button>
          <label className="mt-3 flex flex-col gap-1 text-sm">
            {startLabel}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={startText}
              onChange={(event) => onStart(event.target.value)}
              className="h-12 rounded-xl border bg-background px-3 text-base tabular-nums"
            />
          </label>
          <label className="mt-3 flex flex-col gap-1 text-sm">
            {endLabel}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={endText}
              onChange={(event) => onEnd(event.target.value)}
              className="h-12 rounded-xl border bg-background px-3 text-base tabular-nums"
            />
          </label>
          {kmValue ? <p className="mt-3 text-sm">{kmLabel}: <span className="tabular-nums">{kmValue}</span></p> : null}
          {meterLow ? <p className="mt-3 text-sm text-destructive">{meterLow}</p> : null}
          <label className="mt-3 flex flex-col gap-1 text-sm">
            {useLabel}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={useText}
              onChange={(event) => onUse(event.target.value)}
              className="h-12 rounded-xl border bg-background px-3 text-base tabular-nums"
            />
          </label>
          {litersLabel && liters ? (
            <dl className="mt-3 flex flex-col gap-1 text-sm">
              <Row label={litersLabel} value={liters} />
              {fuelLabel && fuel ? <Row label={fuelLabel} value={fuel} /> : null}
              {costLabel && cost ? <Row label={costLabel} value={cost} /> : null}
              {eachLabel && each ? <Row label={eachLabel} value={each} /> : null}
            </dl>
          ) : null}
          {fuelMissing ? <p className="mt-3 text-sm text-muted-foreground">{fuelMissing}</p> : null}
          {fuelNeed ? <p className="mt-3 text-sm text-muted-foreground">{fuelNeed}</p> : null}
        </div>
        )}
        <dl className="mt-4 flex flex-col gap-2 border-t pt-4 text-sm">
          <Row label={wearLabel} value={wearValue} />
          <Row label={kmLabel} value={kmValue ?? "—"} />
          <Row label={hoursLabel} value={road} />
        </dl>
        {wearMissing ? <p className="mt-3 text-sm text-muted-foreground">{wearMissing}</p> : null}
        <p className="mt-4 text-sm text-muted-foreground">{roadLabel}</p>
        <p className="text-xl font-semibold tabular-nums">{road}</p>
        <p className="mt-4 text-sm text-muted-foreground">{earnedLabel}</p>
        <p className="text-3xl font-semibold tabular-nums">{earned}</p>
        <dl className="mt-4 flex flex-col gap-1 text-sm">
          {wageLabel && wage ? <Row label={wageLabel} value={wage} /> : null}
          <Row label={tipLabel} value={tips} />
          {moneyRows.map((row) => (
            <Row key={row.id} label={row.label} value={row.value} />
          ))}
        </dl>
        {rateMissing ? <p className="mt-3 text-sm text-muted-foreground">{rateMissing}</p> : null}
        <p className="mt-4 text-sm text-muted-foreground">{pointsLabel}</p>
        <p className="text-xl font-semibold tabular-nums">{points}</p>
        {gifts.length > 0 ? (
          <ul className="mt-4 flex flex-col gap-2">
            {gifts.map((gift) => (
              <li key={gift.id} className="rounded-xl bg-muted px-3 py-2">
                <p className="text-sm font-medium">{gift.label}</p>
                <p className="text-sm">{gift.note}</p>
              </li>
            ))}
          </ul>
        ) : null}
        <button
          type="button"
          className={cn(buttonVariants(), "mt-5 h-12 w-full text-base disabled:opacity-50")}
          disabled={!canClose}
          onClick={onDone}
        >
          {doneLabel}
        </button>
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}

type Spark = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  decay: number
  color: string
  radius: number
}

function Fireworks({ onDone }: { onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    let alive = true
    let finished = false
    const sparks: Spark[] = []
    const colors = ["#fff6d8", "#ffd56a", "#ff8a3d", "#ffffff", "#ffb703"]
    const ratio = Math.min(window.devicePixelRatio || 1, 2)

    function size() {
      const width = window.innerWidth
      const height = window.innerHeight
      canvas!.width = Math.floor(width * ratio)
      canvas!.height = Math.floor(height * ratio)
      ctx!.setTransform(ratio, 0, 0, ratio, 0, 0)
      return { width, height }
    }

    let view = size()

    function fit() {
      const width = window.innerWidth
      const height = window.innerHeight
      const nextW = Math.floor(width * ratio)
      const nextH = Math.floor(height * ratio)
      if (canvas!.width !== nextW || canvas!.height !== nextH) {
        canvas!.width = nextW
        canvas!.height = nextH
        ctx!.setTransform(ratio, 0, 0, ratio, 0, 0)
        ctx!.fillStyle = "#0c0c10"
        ctx!.fillRect(0, 0, width, height)
      }
      return { width, height }
    }

    function burst(x: number, y: number, count: number) {
      for (let index = 0; index < count; index += 1) {
        const angle = (Math.PI * 2 * index) / count + Math.random() * 0.25
        const speed = 1.5 + Math.random() * 3
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          decay: 0.008 + Math.random() * 0.012,
          color: colors[index % colors.length] ?? "#fff6d8",
          radius: 1.4 + Math.random() * 1.6,
        })
      }
    }

    const plan = reduce
      ? [{ at: 1, x: 0.5, y: 0.38, count: 20 }]
      : [
          { at: 1, x: 0.32, y: 0.3, count: 48 },
          { at: 16, x: 0.7, y: 0.26, count: 42 },
          { at: 32, x: 0.5, y: 0.4, count: 56 },
          { at: 52, x: 0.22, y: 0.46, count: 36 },
          { at: 68, x: 0.78, y: 0.36, count: 44 },
          { at: 86, x: 0.48, y: 0.22, count: 50 },
        ]
    const limit = reduce ? 55 : 150
    let frame = 0
    let raf = 0
    try {
      navigator.vibrate?.([12, 40, 18, 50, 24])
    } catch {
      // Vibration is optional.
    }

    function tick() {
      if (!alive || finished) return
      frame += 1
      view = fit()
      for (const item of plan) {
        if (frame === item.at) burst(view.width * item.x, view.height * item.y, item.count)
      }
      ctx!.fillStyle = "rgba(12, 12, 16, 0.25)"
      ctx!.fillRect(0, 0, view.width, view.height)
      for (const spark of sparks) {
        if (spark.life <= 0) continue
        spark.vy += 0.03
        spark.x += spark.vx
        spark.y += spark.vy
        spark.vx *= 0.986
        spark.life -= spark.decay
        ctx!.globalAlpha = Math.max(spark.life, 0)
        ctx!.fillStyle = spark.color
        ctx!.beginPath()
        ctx!.arc(spark.x, spark.y, spark.radius, 0, Math.PI * 2)
        ctx!.fill()
      }
      ctx!.globalAlpha = 1
      if (frame >= limit) {
        finished = true
        onDoneRef.current()
        return
      }
      raf = requestAnimationFrame(tick)
    }

    ctx.fillStyle = "#0c0c10"
    ctx.fillRect(0, 0, view.width, view.height)
    raf = requestAnimationFrame(tick)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
    }
  }, [])

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-[#0c0c10]" aria-hidden>
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>,
    document.body,
  )
}

const HOME_PROMPT_KEY = "driver-home-closed:"

function homePromptDismissed(day: string) {
  try {
    return sessionStorage.getItem(HOME_PROMPT_KEY + day) === "1"
  } catch {
    return false
  }
}

function rememberHomePromptDismissed(day: string) {
  try {
    sessionStorage.setItem(HOME_PROMPT_KEY + day, "1")
  } catch {
    // The window still closes for this visit.
  }
}

function distanceKm(fromLat: number, fromLng: number, toLat: number, toLng: number) {
  const earth = 6371
  const lat = ((toLat - fromLat) * Math.PI) / 180
  const lng = ((toLng - fromLng) * Math.PI) / 180
  const a =
    Math.sin(lat / 2) ** 2 +
    Math.cos((fromLat * Math.PI) / 180) * Math.cos((toLat * Math.PI) / 180) * Math.sin(lng / 2) ** 2
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(a)))
}

async function compressPhoto(file: File) {
  try {
    const bitmap = await createImageBitmap(file)
    const longest = Math.max(bitmap.width, bitmap.height)
    const scale = Math.min(1, 1600 / longest)
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext("2d")
    if (!context) return file
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72))
    bitmap.close()
    return blob ?? file
  } catch {
    return file
  }
}

