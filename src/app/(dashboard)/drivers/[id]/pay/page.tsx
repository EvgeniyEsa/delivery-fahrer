import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense, type ReactNode } from "react"

import { addDriverBonus, deleteDriverBonus, saveDriverPoints, saveDriverRate, saveFuelPrice, saveWearRate } from "@/app/(dashboard)/pay/actions"
import { findOfficeDriver, listOfficeDrivers } from "@/lib/office-drivers"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { todayInBerlin } from "@/lib/delivery-date"
import { readDriverPay, readDriverPayWithFuel } from "@/lib/driver-pay"
import { fuelPriceFromFill, lastFuelFill } from "@/lib/fuel-fill"
import { listReceipts } from "@/lib/receipt-store"
import { listDriverBaskets } from "@/lib/driver-basket"
import { listProducts } from "@/lib/products"
import { formatMeasure, formatPayEuro, perDelivery, tourCost, type BonusKind, type DriverStart, type SettledDay } from "@/lib/driver-pay-math"
import { cn } from "cn"

export const metadata: Metadata = {
  title: "Оплата водителя",
}

const KIND_LABEL: Record<BonusKind, string> = {
  money: "Деньги",
  massage: "Массаж",
  car: "Машина",
}

export default function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string | string[] }>
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Загрузка…</p>}>
      <DriverPay params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function DriverPay({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string | string[] }>
}) {
  await connection()
  const { id } = await params
  const driver = findOfficeDriver(await listOfficeDrivers(), id)
  if (!driver) notFound()
  if (!driver.current) {
    return (
      <div className="flex flex-col gap-3">
        <Link href="/drivers/pay" className="w-fit text-sm text-muted-foreground underline">
          К оплате
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Оплата: {driver.name}</h1>
        <p className="text-sm text-muted-foreground">Оплата этого водителя ещё не заведена.</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/drivers/pay" className="w-fit text-sm text-muted-foreground underline">
          К оплате
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Оплата: {driver.name}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Ставка в час умножается на время от первой до последней отметки за день. Чаевые и денежный бонус прибавляются к заработку водителя. Половина цены товаров из корзины на завтра вычитается из этого заработка. Две булочки до 1 € бесплатны. В конце смены он фотографирует экран дня, где виден расход, и вписывает километры и л/100 км. Литры считаются из этих двух чисел. Стоимость разъезда — зарплата за время в пути плюс топливо. Цена литра задаётся здесь. Пока она пустая, евро за топливо не показывается.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Загрузка…</p>}>
        <PayBoard searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function PayBoard({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>
}) {
  await connection()
  const [stored, pay, receipts, params, today] = await Promise.all([
    readDriverPay(),
    readDriverPayWithFuel(),
    listReceipts(),
    searchParams,
    Promise.resolve(todayInBerlin()),
  ])
  const lastFill = lastFuelFill(receipts)
  const fillPrice = lastFill ? fuelPriceFromFill(lastFill) : null
  const error = Array.isArray(params.error) ? params.error[0] : params.error
  const baskets = await driverBaskets()

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      {error === "rate" ? <ErrorNote>Ставка не записалась. Введите сумму в евро за час. Пустое поле убирает ставку.</ErrorNote> : null}
      {error === "fuel" ? <ErrorNote>Цена литра не записалась. Введите сумму больше нуля. Пустое поле убирает цену.</ErrorNote> : null}
      {error === "wear" ? <ErrorNote>Ставка Verschleißteile не записалась. Введите евро за километр. Пустое поле оставляет ставку незаданной.</ErrorNote> : null}
      {error === "points" ? <ErrorNote>Очки не записались. Нужно целое число от 0.</ErrorNote> : null}
      {error === "bonus" ? (
        <ErrorNote>Бонус не записался. Для денег укажите сумму. Для массажа и машины напишите, что именно.</ErrorNote>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Ставка</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={saveDriverRate} className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm">
              Ставка в час, €
              <input
                name="hourlyRate"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={pay.hourlyRate == null ? "" : String(pay.hourlyRate).replace(".", ",")}
                placeholder="не задана"
                className="h-11 rounded-lg border bg-background px-3 text-base tabular-nums"
              />
            </label>
            <button className={cn(buttonVariants(), "h-11")}>Сохранить ставку</button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Verschleißteile</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={saveWearRate} className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm">
              Евро за километр
              <input
                name="wearRate"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={pay.wearRate == null ? "" : String(pay.wearRate).replace(".", ",")}
                placeholder="не задана"
                className="h-11 rounded-lg border bg-background px-3 text-base tabular-nums"
              />
            </label>
            <button className={cn(buttonVariants(), "h-11")}>Сохранить ставку</button>
          </form>
          <p className="mt-3 text-sm text-muted-foreground">
            Пока поле пустое, километры личного пробега на ставку не умножаются.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Топливо</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <form action={saveFuelPrice} className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm">
              Цена литра, €
              <input
                name="fuelPrice"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={stored.fuelPrice == null ? "" : String(stored.fuelPrice).replace(".", ",")}
                placeholder="не задана"
                className="h-11 rounded-lg border bg-background px-3 text-base tabular-nums"
              />
            </label>
            <button className={cn(buttonVariants(), "h-11")}>Сохранить цену</button>
          </form>
          {lastFill ? (
            <p className="text-sm text-muted-foreground">
              Последний чек заправки: {lastFill.seller || "АЗС"}, {lastFill.date.split("-").reverse().join(".")}, {formatPayEuro(lastFill.gross)}
              {lastFill.liters != null ? `, ${formatMeasure(lastFill.liters)} л` : ""}.
              {fillPrice != null
                ? ` Цена литра с этого чека ${formatPayEuro(fillPrice)}. Расход тура считается по ней.`
                : " На чеке нет литров, поэтому цена литра пока берётся из поля выше."}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Чека заправки ещё нет. Пока цена литра берётся из поля выше.</p>
          )}
          <FuelDays days={pay.days} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Корзина</CardTitle>
        </CardHeader>
        <CardContent>
          {baskets.length === 0 ? (
            <p className="text-sm text-muted-foreground">Водитель пока ничего не отложил.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {baskets.map((basket) => {
                const [year, month, date] = basket.day.split("-")
                return (
                  <li key={basket.day} className="rounded-lg border px-3 py-2 text-sm">
                    <p className="font-medium">{`${date}.${month}.${year}`}</p>
                    <ul className="mt-1 text-muted-foreground">
                      {basket.lines.map((line, index) => (
                        <li key={`${basket.day}-${index}`}>
                          {line.quantity} × {line.name}
                          {line.free > 0 ? ` · ${line.free} бесплатно` : ""}
                          {` · ${line.bakery}`}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1">К вычету {formatPayEuro(basket.charge)}</p>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Очки</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={saveDriverPoints} className="flex flex-wrap items-end gap-3">
            <label className="flex w-32 flex-col gap-1 text-sm">
              Сейчас
              <input
                name="points"
                inputMode="numeric"
                autoComplete="off"
                defaultValue={String(pay.points)}
                className="h-11 rounded-lg border bg-background px-3 text-base tabular-nums"
              />
            </label>
            <button className={cn(buttonVariants(), "h-11")}>Сохранить очки</button>
          </form>
          <p className="text-sm text-muted-foreground">
            Балл начисляется, когда водитель начинает смену до 7:00 в будни и до 8:30 в субботу и воскресенье.
          </p>
          <StartList starts={pay.starts} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Бонус</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <form action={addDriverBonus} className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              День
              <input name="day" type="date" required defaultValue={today} className="h-11 rounded-lg border bg-background px-3 text-base" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Вид
              <select name="kind" defaultValue="money" className="h-11 rounded-lg border bg-background px-3 text-base">
                <option value="money">Деньги</option>
                <option value="massage">Массаж</option>
                <option value="car">Машина</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Сумма, €
              <input
                name="amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="только для денег"
                className="h-11 rounded-lg border bg-background px-3 text-base tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Что это
              <input
                name="note"
                maxLength={80}
                autoComplete="off"
                placeholder="массаж, мойка, топливо"
                className="h-11 rounded-lg border bg-background px-3 text-base"
              />
            </label>
            <button className={cn(buttonVariants(), "h-11 sm:col-span-2")}>Добавить бонус</button>
          </form>
          {pay.bonuses.length === 0 ? (
            <p className="text-sm text-muted-foreground">Бонусов пока нет.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {pay.bonuses.map((bonus) => (
                <li key={bonus.id} className="flex items-center gap-3 rounded-lg border px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {bonus.day} · {KIND_LABEL[bonus.kind]}
                      {bonus.amount != null ? ` · ${formatPayEuro(bonus.amount)}` : ""}
                    </p>
                    {bonus.note ? <p className="truncate text-sm text-muted-foreground">{bonus.note}</p> : null}
                  </div>
                  <form action={deleteDriverBonus}>
                    <input type="hidden" name="id" value={bonus.id} />
                    <button className={cn(buttonVariants({ variant: "outline" }), "h-9")}>Удалить</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function FuelDays({ days }: { days: Record<string, SettledDay> }) {
  const rows = Object.entries(days)
    .flatMap(([day, row]) => {
      if (row.km == null || row.per100 == null || row.liters == null) return []
      const cost = tourCost(row.wage, row.fuelEuro)
      return [
        {
          day,
          km: row.km,
          per100: row.per100,
          liters: row.liters,
          wage: row.wage,
          fuelEuro: row.fuelEuro,
          cost,
          each: perDelivery(cost, row.deliveries),
          photo: row.photo,
        },
      ]
    })
    .sort((left, right) => right.day.localeCompare(left.day))
    .slice(0, 14)

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Закрытых дней с расходом пока нет.</p>

  return (
    <ul className="flex flex-col gap-2">
      {rows.map((row) => {
        const [year, month, date] = row.day.split("-")
        return (
          <li key={row.day} className="rounded-lg border px-3 py-2 text-sm">
            <p className="font-medium">{`${date}.${month}.${year}`}</p>
            <p className="text-muted-foreground">
              {formatMeasure(row.km)} km · {formatMeasure(row.per100)} л/100 км · {formatMeasure(row.liters)} л
            </p>
            <p>
              Топливо {row.fuelEuro == null ? "—" : formatPayEuro(row.fuelEuro)}
              {" · "}
              зарплата {row.wage == null ? "ставка не задана" : formatPayEuro(row.wage)}
            </p>
            {row.cost != null ? (
              <p>
                Стоимость {formatPayEuro(row.cost)}
                {row.each != null ? ` · на доставку ${formatPayEuro(row.each)}` : ""}
              </p>
            ) : null}
            {row.photo ? (
              <a className="underline" href={`/driver-fuel?day=${row.day}`}>
                Фото
              </a>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

function StartList({ starts }: { starts: Record<string, DriverStart> }) {
  const rows = Object.entries(starts)
    .sort((left, right) => right[0].localeCompare(left[0]))
    .slice(0, 8)
  if (rows.length === 0) return null
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {rows.map(([day, start]) => {
        const [year, month, date] = day.split("-")
        const clock = new Intl.DateTimeFormat("ru-RU", {
          timeZone: "Europe/Berlin",
          hour: "2-digit",
          minute: "2-digit",
        })
        const time = clock.format(new Date(start.at))
        const until = start.until && start.until > start.at ? clock.format(new Date(start.until)) : ""
        return (
          <li key={day}>
            {`${date}.${month}.${year}`} · {until ? `${time}–${until}` : time} · {start.points > 0 ? "+1 за вовремя" : "позже, без балла"}
          </li>
        )
      })}
    </ul>
  )
}

async function driverBaskets() {
  try {
    return await listDriverBaskets(await listProducts())
  } catch {
    return []
  }
}

function ErrorNote({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{children}</p>
}
