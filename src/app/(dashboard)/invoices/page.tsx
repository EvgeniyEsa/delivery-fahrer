import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { InvoiceBoard } from "@/components/invoice-board"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  ensureDueInvoices,
  invoiceClients,
  listInvoices,
  mailingItems,
  mailingWindow,
  monthName,
  upcomingInvoiceNumber,
  type InvoiceWait,
} from "@/lib/invoices"
import { listSubscribers } from "@/lib/subscribers"

export const metadata: Metadata = {
  title: "Rechnungen",
}

export default function InvoicesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Счета</h1>
        <p className="text-sm text-muted-foreground">
          B2B — каждые две недели, 1–15 и с 16-го до конца месяца. B2C — раз в
          месяц. Счёт появляется на следующий день после конца периода. Цена
          берётся из каталога, недостающую цену программа не придумывает. Тот
          же счёт виден клиенту B2B в разделе Alle Rechnungen: его можно скачать
          и распечатать. Номер ставится сам: сейчас R26-1765, с 2027 года с R27-0001.
        </p>
      </div>
      <Suspense fallback={<ListFallback />}>
        <InvoiceWorkspace />
      </Suspense>
    </div>
  )
}

async function InvoiceWorkspace() {
  await connection()
  let error = ""
  let invoices: Awaited<ReturnType<typeof listInvoices>> = []
  let clients: ReturnType<typeof invoiceClients> = []
  let subscribers: Awaited<ReturnType<typeof listSubscribers>> = []
  let waiting: InvoiceWait[] = []

  try {
    subscribers = await listSubscribers()
    const due = await ensureDueInvoices()
    invoices = await listInvoices()
    clients = invoiceClients(subscribers)
    waiting = due.waiting
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Не удалось открыть счета"
  }

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Счета</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-destructive">{error}</p>
        </CardContent>
      </Card>
    )
  }

  const range = berlinMonthRange()
  const window = mailingWindow(Number(range.year), Number(range.month), Number(range.day))
  return (
    <>
    {waiting.length > 0 ? (
      <Card>
        <CardHeader>
          <CardTitle>Ждут цену</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p className="text-muted-foreground">
            Период уже закрыт, но счёт не создан: у позиции нет одной цены в каталоге или не указана доставка.
          </p>
          <ul className="flex flex-col gap-2">
            {waiting.slice(0, 20).map((item) => (
              <li key={`${item.customerName}-${item.periodLabel}`}>
                <span className="font-medium">{item.customerName}</span>
                <span className="text-muted-foreground"> · {item.periodLabel}</span>
                <span className="block text-muted-foreground">{item.reason}</span>
              </li>
            ))}
          </ul>
          {waiting.length > 20 ? (
            <p className="text-muted-foreground">И ещё {waiting.length - 20}.</p>
          ) : null}
        </CardContent>
      </Card>
    ) : null}
    <InvoiceBoard
      invoices={invoices}
      clients={clients}
      nextNumber={await upcomingInvoiceNumber()}
      defaultFrom={range.from}
      defaultTo={range.to}
      currentYear={Number(range.year)}
      currentMonth={Number(range.month)}
      mailing={{
        year: window.year,
        month: window.month,
        label: `${monthName(window.month)} ${window.year}`,
        scheduled: window.scheduled,
        items: mailingItems(invoices, subscribers, window.year, window.month),
      }}
    />
    </>
  )
}

function berlinMonthRange(now = new Date()) {
  const iso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
  const [year, month, day] = iso.split("-")
  const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()
  return {
    from: `${year}-${month}-01`,
    to: `${year}-${month}-${String(last).padStart(2, "0")}`,
    year,
    month,
    day,
  }
}

function ListFallback() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Счета</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-40 w-full" />
      </CardContent>
    </Card>
  )
}
