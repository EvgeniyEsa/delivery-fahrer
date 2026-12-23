import Link from "next/link"

import { logoutB2b } from "@/app/order/login/actions"
import { customerOrderMenu } from "@/lib/customer-order-layout"

const LINKS = [
  ["lieferscheine", "Alle Lieferscheine"],
  ["rechnungen", "Alle Rechnungen"],
  ["einstellungen", "Einstellungen"],
] as const

export function OrderDocumentsMenu({
  token,
  base = "/order",
  current,
}: {
  token: string
  base?: "/order" | "/abo"
  current?: (typeof LINKS)[number][0]
}) {
  return (
    <nav aria-label="Unterlagen" className={customerOrderMenu}>
      {current ? (
        <Link href={`${base}/${token}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
          {base === "/abo" ? "Zum Abo" : "Zur Bestellung"}
        </Link>
      ) : null}
      {LINKS.map(([path, label]) =>
        current === path ? (
          <span key={path} aria-current="page" className="inline-flex min-h-11 items-center font-medium">
            {label}
          </span>
        ) : (
          <Link key={path} href={`${base}/${token}/${path}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
            {label}
          </Link>
        ),
      )}
      <form action={logoutB2b}>
        <button type="submit" className="inline-flex min-h-11 items-center text-left underline underline-offset-4">
          Abmelden
        </button>
      </form>
    </nav>
  )
}
