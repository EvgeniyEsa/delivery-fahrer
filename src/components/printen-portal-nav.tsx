import Link from "next/link"

import { PrintenMailBadge } from "@/components/printen-mail-badge"

const FILTERS = [
  { id: "all", label: "Всё" },
  { id: "driver", label: "Водитель" },
  { id: "purchase", label: "Закупки" },
  { id: "sale", label: "Продажи" },
  { id: "expense", label: "Расходы" },
] as const

export function PrintenPortalNav({ active }: { active: string }) {
  const tabClass = (selected: boolean) =>
    `flex h-9 shrink-0 items-center rounded-lg px-3 text-sm whitespace-nowrap md:w-full ${selected ? "bg-foreground text-background" : "bg-muted"}`

  return (
    <nav className="flex flex-wrap gap-2 md:sticky md:top-4 md:w-44 md:shrink-0 md:flex-col" aria-label="Printen">
      <Link href="/printen" className={tabClass(active === "bestellungen")}>
        Bestellungen
      </Link>
      <Link href="/printen/mail" className={`${tabClass(active === "mail")} gap-2`}>
        Почта
        <PrintenMailBadge />
      </Link>
      {FILTERS.map((item) => (
        <Link key={item.id} href={`/printen?tab=${item.id}`} className={tabClass(active === item.id)}>
          {item.label}
        </Link>
      ))}
      <Link
        href="/printen?tab=amazon"
        className={`${tabClass(active === "amazon")} h-auto py-2 text-left leading-snug`}
      >
        Все заказы Amazon
      </Link>
      <Link href="/printen/profit" className={tabClass(active === "profit")}>
        Прибыль
      </Link>
      <Link
        href="/printen/rechnung"
        className={`${tabClass(active === "rechnung")} h-auto py-2 text-left leading-snug`}
      >
        Rechnung generieren
      </Link>
    </nav>
  )
}
