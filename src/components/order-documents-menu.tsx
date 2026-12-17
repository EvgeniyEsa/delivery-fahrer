import Link from "next/link"

import { logoutB2b } from "@/app/order/login/actions"

const LINKS = [
  ["lieferscheine", "Alle Lieferscheine"],
  ["rechnungen", "Alle Rechnungen"],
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
    <nav aria-label="Unterlagen" className="sticky top-6 flex w-48 shrink-0 flex-col items-start gap-1 print:hidden">
      {current ? (
        <Link href={`${base}/${token}`} className="py-1 underline underline-offset-4">
          {base === "/abo" ? "Zum Abo" : "Zur Bestellung"}
        </Link>
      ) : null}
      {LINKS.map(([path, label]) =>
        current === path ? (
          <span key={path} aria-current="page" className="py-1 font-medium">
            {label}
          </span>
        ) : (
          <Link key={path} href={`${base}/${token}/${path}`} className="py-1 underline underline-offset-4">
            {label}
          </Link>
        ),
      )}
      <form action={logoutB2b}>
        <button type="submit" className="py-1 text-left underline underline-offset-4">
          Abmelden
        </button>
      </form>
    </nav>
  )
}
