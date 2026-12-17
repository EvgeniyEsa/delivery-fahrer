import { connection } from "next/server"

import { CoverMainOrderButton } from "@/components/cover-main-order-button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { recentB2bOrders } from "@/lib/b2b-order-notice"
import { mainMailCoverActions } from "@/lib/main-mail-cover"

export async function B2bOrderNotices() {
  await connection()
  const [events, covers] = await Promise.all([recentB2bOrders(), mainMailCoverActions()])
  const shown = new Set(events.map((event) => event.id))
  const extra = covers.filter((cover) => !shown.has(cover.eventId))

  return (
    <Card>
      <CardHeader>
        <CardTitle>Заказы B2B</CardTitle>
        <CardDescription>
          Когда клиент отправляет заказ до дедлайна, отметка появляется здесь и в Slack. Поздний заказ можно
          отметить как уже ушедший в основной заказ пекарни: в 21:01 эти количества не повторятся.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {events.length === 0 && extra.length === 0 ? (
          <p className="text-muted-foreground">Со страницы заказа пока ничего не приходило.</p>
        ) : (
          <>
            {extra.map((cover) => (
              <article key={cover.eventId} className="rounded-lg bg-muted/40 px-3 py-2">
                <p className="font-medium">{cover.customerName}</p>
                <p className="text-sm text-muted-foreground">Доставка {cover.dayLabel}</p>
                <CoverMainOrderButton
                  subscriberId={cover.subscriberId}
                  day={cover.day}
                  coveredAt={cover.coveredAt}
                  coveredClock={cover.coveredClock}
                  stale={cover.stale}
                />
              </article>
            ))}
            {events.map((event) => {
              const cover = covers.find((item) => item.eventId === event.id)
              return (
                <article key={event.id} className="rounded-lg bg-muted/40 px-3 py-2">
                  <p className="font-medium">
                    {event.customerName}{" "}
                    <span className={event.late ? "text-amber-700" : "text-green-700"}>
                      {event.late ? "поздно" : event.first ? "вовремя" : "правка вовремя"}
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Доставка {event.dayLabel}
                    {event.slip ? `, Lieferschein ${event.slip}` : ""} · {event.clock} · {event.pieces} шт.
                  </p>
                  <ul className="mt-1 text-sm">
                    {event.rows.slice(0, 8).map((row) => (
                      <li key={row}>{row}</li>
                    ))}
                    {event.rows.length > 8 ? <li>и ещё {event.rows.length - 8}</li> : null}
                  </ul>
                  {cover ? (
                    <CoverMainOrderButton
                      subscriberId={cover.subscriberId}
                      day={cover.day}
                      coveredAt={cover.coveredAt}
                      coveredClock={cover.coveredClock}
                      stale={cover.stale}
                    />
                  ) : null}
                </article>
              )
            })}
          </>
        )}
      </CardContent>
    </Card>
  )
}
