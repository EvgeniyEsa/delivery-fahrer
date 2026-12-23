"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Fragment, useEffect, useState } from "react"
import {
  Calendar,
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
  ClipboardList,
  Route,
  ShoppingBag,
  Store,
  BadgeEuro,
  PieChart,
  Wheat,
  Link2,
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
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"

const MAIL_MENU_POLL_MS = 60_000

const navigation = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { title: "Доска", href: "/kanban", icon: Kanban },
  { title: "Календарь", href: "/calendar", icon: Calendar },
  { title: "Заказы", href: "/orders", icon: Package },
  { title: "Маршруты", href: "/routes", icon: Route },
  { title: "Исключения", href: "/exceptions", icon: CalendarOff },
  { title: "Абонементы", href: "/subscriptions", icon: Repeat },
  { title: "Пароли B2B", href: "/b2b-access", icon: KeyRound },
  { title: "Кабинеты B2C", href: "/b2c-access", icon: KeyRound },
  { title: "Счета", href: "/invoices", icon: Receipt },
  { title: "Почта", href: "/mail", icon: Mail },
  { title: "Amazon", href: "/amazon", icon: ShoppingBag },
  { title: "Amazon Заказы", href: "/amazon/orders", icon: ClipboardList },
  { title: "Учёт Printen", href: "/ledger", icon: Warehouse },
  { title: "Finanzbericht", href: "/finance", icon: PieChart },
  { title: "Чистая прибыль", href: "/profit", icon: BadgeEuro },
  { title: "Прибыль Printen", href: "/ledger/profit", icon: BadgeEuro },
  { title: "Rechnung generieren", href: "/printen/rechnung", icon: FileText },
  { title: "Продукты", href: "/products", icon: Wheat },
  { title: "Пекарня", href: "/bakery", icon: Store },
  { title: "Закупки", href: "/links", icon: Link2 },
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

function DriversMenu({
  pathname,
  drivers,
  onNavigate,
}: {
  pathname: string
  drivers: { id: string; name: string }[]
  onNavigate: () => void
}) {
  const sectionActive = pathname === "/drivers" || pathname.startsWith("/drivers/") || pathname === "/driver" || pathname.startsWith("/driver/")
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link href="/drivers" />}
        isActive={sectionActive}
        tooltip="Водители"
        aria-current={pathname === "/drivers" ? "page" : undefined}
        onClick={onNavigate}
      >
        <Navigation />
        <span>Водители</span>
      </SidebarMenuButton>
      <SidebarMenuSub>
        {drivers.map((driver) => {
          const href = `/drivers/${driver.id}`
          const active = pathname === href || pathname.startsWith(`${href}/`)
          return (
            <SidebarMenuSubItem key={driver.id}>
              <SidebarMenuSubButton render={<Link href={href} />} isActive={active} onClick={onNavigate}>
                <span>{driver.name}</span>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          )
        })}
        <SidebarMenuSubItem>
          <SidebarMenuSubButton
            render={<Link href="/drivers/pay" />}
            isActive={pathname === "/drivers/pay" || pathname.endsWith("/pay")}
            onClick={onNavigate}
          >
            <span>Оплата</span>
          </SidebarMenuSubButton>
        </SidebarMenuSubItem>
      </SidebarMenuSub>
    </SidebarMenuItem>
  )
}

export function AppSidebar({
  drivers = [],
}: {
  lieferscheinIds?: string[]
  drivers?: { id: string; name: string }[]
}) {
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
                  <Fragment key={item.href}>
                    <SidebarMenuItem>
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
                    {item.href === "/routes" ? (
                      <DriversMenu pathname={pathname} drivers={drivers} onNavigate={() => setOpenMobile(false)} />
                    ) : null}
                  </Fragment>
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
