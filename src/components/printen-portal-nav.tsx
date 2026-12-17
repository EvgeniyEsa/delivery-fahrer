import Link from "next/link"

const FILTERS = [
  { id: "all", label: "Всё" },
  { id: "driver", label: "Водитель" },
  { id: "purchase", label: "Закупки" },
  { id: "sale", label: "Продажи" },
  { id: "expense", label: "Расходы" },
] as const

export function PrintenPortalNav({ active }: { active: string }) {
  const tabClass = (selected: boolean) =>
    `flex h-9 items-center rounded-lg px-3 text-sm w-full ${selected ? "bg-foreground text-background" : "bg-muted"}`

  return (
    <nav className="sticky top-4 flex w-44 shrink-0 flex-col gap-2" aria-label="Printen">
      <Link href="/printen" className={tabClass(active === "bestellungen")}>
        Bestellungen
      </Link>
      <Link href="/printen/mail" className={tabClass(active === "mail")}>
        Почта
      </Link>
      {FILTERS.map((item) => (
        <Link key={item.id} href={`/printen?tab=${item.id}`} className={tabClass(active === item.id)}>
          {item.label}
        </Link>
      ))}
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
