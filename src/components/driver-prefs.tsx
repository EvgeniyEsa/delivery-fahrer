"use client"

import { createContext, useContext, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"

import { logoutDriver, saveDriverHome } from "@/app/driver/actions"
import { buttonVariants } from "@/components/ui/button"
import {
  DRIVER_LANGS,
  driverLocale,
  driverPhrase,
  driverRtl,
  normalizeDriverLang,
  type DriverLang,
  type PhraseKey,
} from "@/lib/driver-phrases"
import type { DriverHome } from "@/lib/driver-home"
import { formatDriveSpan, formatPayEuro, type DriverDayStat } from "@/lib/driver-pay-math"
import { cn } from "cn"

type Prefs = {
  lang: DriverLang
  theme: "light" | "dark"
  locale: string
}

const DriverPrefsContext = createContext<Prefs | null>(null)
const SetterContext = createContext<((next: Prefs) => void) | null>(null)

export function DriverPrefsProvider({
  initial,
  children,
}: {
  initial: Prefs
  children: ReactNode
}) {
  const [prefs, setPrefs] = useState(initial)
  return (
    <DriverPrefsContext.Provider value={prefs}>
      <SetterContext.Provider value={setPrefs}>
        <div
          data-driver-locale={prefs.locale}
          lang={prefs.locale}
          dir={driverRtl(prefs.lang) ? "rtl" : "ltr"}
          className={cn(
            "flex min-h-dvh flex-1 flex-col bg-background text-foreground",
            prefs.theme === "dark" && "dark",
          )}
        >
          {children}
        </div>
      </SetterContext.Provider>
    </DriverPrefsContext.Provider>
  )
}

export function useDriverPhrase() {
  const prefs = useContext(DriverPrefsContext)
  const lang = prefs?.lang ?? "de"
  function t(key: PhraseKey, vars?: Record<string, string | number>) {
    return driverPhrase(lang, key, vars)
  }
  return { t, locale: prefs?.locale ?? "de-DE", lang }
}

export function DriverLine({ phrase }: { phrase: PhraseKey }) {
  const { t } = useDriverPhrase()
  return t(phrase)
}

function DayStats({ history }: { history: DriverDayStat[] }) {
  const { t } = useDriverPhrase()
  const rows = [...history].sort((left, right) => (left.day < right.day ? -1 : 1))
  const minutes = rows.reduce((sum, row) => sum + row.minutes, 0)
  const earned = Math.round(rows.reduce((sum, row) => sum + row.earned, 0) * 100) / 100
  const knownTips = rows.flatMap((row) => (row.tips == null ? [] : [row.tips]))
  const tips = Math.round(knownTips.reduce((sum, value) => sum + value, 0) * 100) / 100

  return (
    <div className="border-t pt-3">
      <p className="text-sm font-medium">{t("statsTitle")}</p>
      <div className="mt-2 overflow-x-auto rounded-xl bg-white px-3 py-2 text-sm text-zinc-900 ring-1 ring-zinc-200">
        <table className="summary-zebra w-full border-separate border-spacing-0">
          <thead>
            <tr className="text-left text-zinc-500">
              <th className="py-2 pr-3 font-medium" />
              <th className="px-2 py-2 text-right font-medium">{t("onTheRoad")}</th>
              <th className="px-2 py-2 text-right font-medium">{t("pastEarned")}</th>
              <th className="px-2 py-2 text-right font-medium">{t("tipLine")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const shade = index % 2 === 0 ? "bg-white" : "bg-zinc-100"
              return (
                <tr key={row.day}>
                  <td className={`whitespace-nowrap py-1.5 pr-3 tabular-nums ${shade}`}>{sheetDate(row.day)}</td>
                  <td className={`px-2 py-1.5 text-right whitespace-nowrap tabular-nums ${shade}`}>
                    {formatDriveSpan(row.minutes)}
                  </td>
                  <td className={`px-2 py-1.5 text-right whitespace-nowrap tabular-nums ${shade}`}>
                    {formatPayEuro(row.earned)}
                  </td>
                  <td className={`px-2 py-1.5 text-right whitespace-nowrap tabular-nums ${shade}`}>
                    {row.tips == null ? "—" : formatPayEuro(row.tips)}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td className="whitespace-nowrap border-t-2 border-zinc-900 py-1.5 pr-3">{t("statsTotal")}</td>
              <td className="border-t-2 border-zinc-900 px-2 py-1.5 text-right whitespace-nowrap tabular-nums">
                {formatDriveSpan(minutes)}
              </td>
              <td className="border-t-2 border-zinc-900 px-2 py-1.5 text-right whitespace-nowrap tabular-nums">
                {formatPayEuro(earned)}
              </td>
              <td className="border-t-2 border-zinc-900 px-2 py-1.5 text-right whitespace-nowrap tabular-nums">
                {knownTips.length > 0 ? formatPayEuro(tips) : "—"}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

function sheetDate(isoDate: string) {
  const [year, month, day] = isoDate.split("-")
  if (!year || !month || !day) return isoDate
  return `${day}.${month}.${year.slice(2)}`
}

function writeDriverCookie(name: "driver-lang" | "driver-theme", value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=31536000; SameSite=Lax`
}

export function DriverSettingsControls({
  home,
  roadLabel,
  road,
  bonusesTitle,
  bonuses,
  pointsLabel,
  points,
  showLogout,
  history = [],
}: {
  home?: { day: string; home: DriverHome } | null
  roadLabel?: string
  road?: string
  bonusesTitle?: string
  bonuses?: { id: string; label: string; note: string; amount: string | null }[]
  pointsLabel?: string
  points?: number
  showLogout?: boolean
  history?: DriverDayStat[]
}) {
  const router = useRouter()
  const prefs = useContext(DriverPrefsContext)
  const setPrefs = useContext(SetterContext)
  const { t } = useDriverPhrase()
  const lang = prefs?.lang ?? "de"
  const theme = prefs?.theme ?? "light"

  function chooseTheme(next: "light" | "dark") {
    writeDriverCookie("driver-theme", next)
    setPrefs?.({ lang, theme: next, locale: driverLocale(lang) })
  }

  function chooseLang(value: string) {
    const next = normalizeDriverLang(value)
    writeDriverCookie("driver-lang", next)
    setPrefs?.({ lang: next, theme, locale: driverLocale(next) })
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-card px-3 py-3 text-card-foreground ring-1 ring-foreground/10">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">{t("theme")}</p>
        <div className="flex items-center gap-2 text-sm">
          <span className={theme === "light" ? "font-medium" : "text-muted-foreground"}>{t("light")}</span>
          <button
            type="button"
            role="switch"
            aria-checked={theme === "dark"}
            aria-label={t("theme")}
            className={cn(
              "relative h-6 w-11 shrink-0 rounded-full",
              theme === "dark" ? "bg-foreground" : "bg-foreground/25",
            )}
            onClick={() => chooseTheme(theme === "dark" ? "light" : "dark")}
          >
            <span
              className={cn(
                "absolute top-0.5 size-5 rounded-full bg-background shadow",
                theme === "dark" ? "left-5" : "left-0.5",
              )}
            />
          </button>
          <span className={theme === "dark" ? "font-medium" : "text-muted-foreground"}>{t("dark")}</span>
        </div>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {t("language")}
        <select
          className="h-11 rounded-md border bg-background px-2 text-base"
          value={lang}
          onChange={(event) => chooseLang(event.target.value)}
        >
          {DRIVER_LANGS.map((item) => (
            <option key={item.code} value={item.code}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {home ? (
        <form action={saveDriverHome} className="flex flex-col gap-2 border-t pt-3">
          <p className="text-sm font-medium">{t("home")}</p>
          <input type="hidden" name="day" value={home.day} />
          <input
            name="name"
            defaultValue={home.home.name}
            required
            placeholder={t("namePlaceholder")}
            dir="auto"
            className="h-11 rounded-md border bg-background px-3 text-base"
          />
          <input
            name="address"
            defaultValue={home.home.address}
            required
            placeholder={t("addressPlaceholder")}
            dir="auto"
            className="h-11 rounded-md border bg-background px-3 text-base"
          />
          <button type="submit" className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")}>
            {t("save")}
          </button>
        </form>
      ) : null}
      {history.length > 0 ? <DayStats history={history} /> : null}
      {roadLabel && road ? (
        <div className="flex flex-col gap-2 border-t pt-3">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-medium">{roadLabel}</p>
            <p className="text-base font-semibold tabular-nums">{road}</p>
          </div>
          {bonusesTitle ? <p className="text-sm font-medium">{bonusesTitle}</p> : null}
          {bonuses && bonuses.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {bonuses.map((bonus) => (
                <li key={bonus.id} className="rounded-xl bg-muted px-3 py-2">
                  <p className="text-sm font-medium">
                    {bonus.label}
                    {bonus.amount ? ` · ${bonus.amount}` : ""}
                  </p>
                  {bonus.note ? <p className="text-sm">{bonus.note}</p> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {pointsLabel != null && points != null ? (
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm">{pointsLabel}</p>
              <p className="text-base font-semibold tabular-nums">{points}</p>
            </div>
          ) : null}
        </div>
      ) : null}
      {showLogout ? (
        <form action={logoutDriver} className="border-t pt-3">
          <button type="submit" className="h-11 w-full text-base text-muted-foreground">
            {t("logout")}
          </button>
        </form>
      ) : null}
    </div>
  )
}
