import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { recentB2bOrders } from "@/lib/b2b-order-notice"

export async function B2bOrderNotices() {
  const events = await recentB2bOrders()

  return (
    <Card>
      <CardHeader>
        <CardTitle>Заказы B2B</CardTitle>
        <CardDescription>
          Когда клиент отправляет заказ до дедлайна, отметка появляется здесь и в Slack.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {events.length === 0 ? (
          <p className="text-muted-foreground">Со страницы заказа пока ничего не приходило.</p>
        ) : (
          events.map((event) => (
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
            </article>
          ))
        )}
      </CardContent>
    </Card>
  )
}
