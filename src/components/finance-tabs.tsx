import Link from "next/link"

export function FinanceTabs({ current }: { current: "bericht" | "wichtige" }) {
  return (
    <nav data-finance-tabs="" aria-label="Finanzbericht" className="flex flex-wrap gap-2">
      <Link
        href="/finance"
        className={current === "bericht" ? "rounded-lg bg-foreground px-3 py-2 text-sm text-background" : "rounded-lg px-3 py-2 text-sm ring-1 ring-foreground/15"}
      >
        Finanzbericht
      </Link>
      <Link
        href="/finance/wichtige"
        className={current === "wichtige" ? "rounded-lg bg-foreground px-3 py-2 text-sm text-background" : "rounded-lg px-3 py-2 text-sm ring-1 ring-foreground/15"}
      >
        Wichtige
      </Link>
    </nav>
  )
}
