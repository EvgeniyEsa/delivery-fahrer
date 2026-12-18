"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import {
  CalendarOff,
  KeyRound,
  Kanban,
  LayoutDashboard,
  Mail,
  Navigation,
  Package,
  Receipt,
  Repeat,
  Warehouse,
  FileText,
  Route,
  ShoppingBag,
  Store,
  Wallet,
  BadgeEuro,
  PieChart,
  Wheat,
} from "lucide-react"

import { mailMenuUnread } from "@/app/(dashboard)/mail/actions"
import { nextMenuBadge } from "@/lib/mail-icon-badge"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"

const MAIL_MENU_POLL_MS = 60_000

const navigation = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { title: "Доска", href: "/kanban", icon: Kanban },
  { title: "Заказы", href: "/orders", icon: Package },
  { title: "Маршруты", href: "/routes", icon: Route },
  { title: "Водитель", href: "/driver", icon: Navigation },
  { title: "Оплата", href: "/pay", icon: Wallet },
  { title: "Исключения", href: "/exceptions", icon: CalendarOff },
  { title: "Абонементы", href: "/subscriptions", icon: Repeat },
  { title: "Пароли B2B", href: "/b2b-access", icon: KeyRound },
  { title: "Кабинеты B2C", href: "/b2c-access", icon: KeyRound },
  { title: "Счета", href: "/invoices", icon: Receipt },
  { title: "Почта", href: "/mail", icon: Mail },
  { title: "Amazon", href: "/amazon", icon: ShoppingBag },
  { title: "Учёт Printen", href: "/ledger", icon: Warehouse },
  { title: "Finanzbericht", href: "/finance", icon: PieChart },
  { title: "Прибыль Printen", href: "/ledger/profit", icon: BadgeEuro },
  { title: "Rechnung generieren", href: "/printen/rechnung", icon: FileText },
  { title: "Продукты", href: "/products", icon: Wheat },
  { title: "Пекарня", href: "/bakery", icon: Store },
]

function MailMenuBadge() {
  const pathname = usePathname()
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    let stopped = false
    async function refresh() {
      try {
        const unread = await mailMenuUnread()
        if (!stopped) setCount((previous) => nextMenuBadge(previous, [unread]))
      } catch {
        // A failed poll keeps the last number on the menu item.
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), MAIL_MENU_POLL_MS)
    const onFocus = () => void refresh()
    window.addEventListener("focus", onFocus)
    return () => {
      stopped = true
      window.clearInterval(timer)
      window.removeEventListener("focus", onFocus)
    }
  }, [pathname])

  if (count == null || count <= 0) return null
  return (
    <SidebarMenuBadge aria-label={`${count} непрочитанных`}>
      {count > 99 ? "99+" : count}
    </SidebarMenuBadge>
  )
}

export function AppSidebar(_props?: { lieferscheinIds?: string[] }) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-1.5">
          <img src="/brand/brotli-mark.png" alt="" className="size-8 shrink-0" />
          <div className="grid min-w-0 text-sm leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate font-medium">Delivery Manager</span>
            <span className="truncate text-xs text-muted-foreground">
              Доставки
            </span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Меню</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navigation.map((item) => {
                const isActive = pathname === item.href

                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      render={<Link href={item.href} />}
                      isActive={isActive}
                      tooltip={item.title}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => setOpenMobile(false)}
                    >
                      <item.icon />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                    {item.href === "/mail" ? <MailMenuBadge /> : null}
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}
