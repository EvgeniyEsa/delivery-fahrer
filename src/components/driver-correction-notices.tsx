import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { recentDriverCorrections } from "@/lib/driver-correction-notice"

export async function DriverCorrectionNotices() {
  const notices = await recentDriverCorrections()

  return (
    <Card>
      <CardHeader>
        <CardTitle>Правки водителя</CardTitle>
        <CardDescription>
          Когда водитель меняет товар или количество, правка появляется здесь и в Slack.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {notices.length === 0 ? (
          <p className="text-muted-foreground">Пока нет правок водителя.</p>
        ) : (
          notices.map((notice) => (
            <article key={notice.id} className="rounded-lg bg-amber-100 px-3 py-2 text-amber-950">
              <p className="font-medium">{notice.customerName}</p>
              <p className="text-sm">
                Доставка {notice.dayLabel}
                {notice.clock ? ` · ${notice.clock}` : ""}
              </p>
              <ul className="mt-1 text-sm">
                {notice.rows.map((row, index) => (
                  <li key={`${notice.id}-${index}`}>{row}</li>
                ))}
              </ul>
            </article>
          ))
        )}
      </CardContent>
    </Card>
  )
}
