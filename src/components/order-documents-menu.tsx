import Link from "next/link"
import { Receipt, Settings } from "lucide-react"

import { PortalMenuLogout } from "@/components/portal-menu-logout"
import { PortalTourButton } from "@/components/portal-tour-button"
import { customerOrderMenu } from "@/lib/customer-order-layout"
import { portalWhatsAppHref } from "@/lib/order-whatsapp"

const LINKS = [
  ["lieferscheine", "Alle Lieferscheine"],
  ["rechnungen", "Alle Rechnungen"],
  ["einstellungen", "Einstellungen"],
] as const

const itemClass = "inline-flex min-h-11 items-center gap-2 underline underline-offset-4"

function ItemLabel({ path, label }: { path: (typeof LINKS)[number][0]; label: string }) {
  return (
    <>
      {path === "rechnungen" ? <Receipt aria-hidden className="size-4 shrink-0" /> : null}
      {path === "einstellungen" ? <Settings aria-hidden className="size-4 shrink-0" /> : null}
      <span>{label}</span>
    </>
  )
}

export function OrderDocumentsMenu({
  token,
  base = "/order",
  current,
  whatsappHref = portalWhatsAppHref(),
}: {
  token: string
  base?: "/order" | "/abo"
  current?: (typeof LINKS)[number][0]
  whatsappHref?: string
}) {
  return (
    <nav aria-label="Unterlagen" className={`${customerOrderMenu} md:min-h-[calc(100vh-3rem)]`}>
      {current ? (
        <Link href={`${base}/${token}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
          {base === "/abo" ? "Zum Abo" : "Zur Bestellung"}
        </Link>
      ) : null}
      {LINKS.map(([path, label]) =>
        current === path ? (
          <span
            key={path}
            aria-current="page"
            title={label}
            data-tour={path === "rechnungen" ? "invoices" : undefined}
            className="inline-flex min-h-11 items-center gap-2 font-medium"
          >
            <ItemLabel path={path} label={label} />
          </span>
        ) : (
          <Link
            key={path}
            href={`${base}/${token}/${path}`}
            title={label}
            aria-label={label}
            data-tour={path === "rechnungen" ? "invoices" : undefined}
            className={itemClass}
          >
            <ItemLabel path={path} label={label} />
          </Link>
        ),
      )}
      <PortalTourButton href={current ? `${base}/${token}?tour=1` : undefined} />
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        title="WhatsApp"
        aria-label="WhatsApp"
        className={`${itemClass} hidden md:inline-flex`}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0 fill-current">
          <path d="M12.04 2C6.58 2 2.15 6.4 2.15 11.83c0 1.74.46 3.44 1.33 4.94L2 22l5.39-1.41a10 10 0 0 0 4.65 1.18h.01c5.46 0 9.89-4.4 9.89-9.84C21.94 6.4 17.5 2 12.04 2m5.76 13.99c-.24.68-1.4 1.25-1.94 1.33-.5.07-1.13.1-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.17-4.93-4.36-.14-.19-1.15-1.53-1.15-2.92 0-1.39.73-2.07.99-2.35.26-.28.57-.35.76-.35h.55c.17 0 .41-.07.64.49.24.58.81 2 .88 2.14.07.14.12.31.02.5-.1.19-.14.31-.28.48-.14.17-.3.37-.42.5-.14.14-.28.29-.12.56.16.28.71 1.17 1.53 1.9 1.05.93 1.94 1.22 2.21 1.36.28.14.44.12.6-.07.17-.19.7-.81.89-1.09.19-.28.37-.23.64-.14.26.1 1.67.79 1.96.93.28.14.47.21.54.33.07.12.07.68-.17 1.36" />
        </svg>
        <span>WhatsApp</span>
      </a>
      <PortalMenuLogout />
    </nav>
  )
}
