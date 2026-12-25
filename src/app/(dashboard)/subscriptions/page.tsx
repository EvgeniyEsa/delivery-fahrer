import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Клиенты",
}

export default function SubscriptionsPage() {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">Клиенты</h1>
      <p className="text-sm text-muted-foreground">
        Карточки клиентов, скидки и заказы стоят в кабинетах.
      </p>
      <p className="text-sm">
        <Link href="/b2b-access" className="underline underline-offset-4">
          Пароли B2B
        </Link>
        {" · "}
        <Link href="/b2c-access" className="underline underline-offset-4">
          Кабинеты B2C
        </Link>
      </p>
    </div>
  )
}
