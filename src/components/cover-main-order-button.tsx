"use client"

import { useActionState } from "react"

import { coverMainBakeryOrder } from "@/app/(dashboard)/dashboard/actions"
import { Button } from "@/components/ui/button"

export function CoverMainOrderButton({
  subscriberId,
  day,
  coveredAt,
  coveredClock,
  stale,
}: {
  subscriberId: string
  day: string
  coveredAt: string | null
  coveredClock: string
  stale: boolean
}) {
  const [state, action, pending] = useActionState(coverMainBakeryOrder, null)
  const covered = Boolean(coveredAt) && !stale

  return (
    <form action={action} className="mt-2 flex flex-col items-start gap-1">
      <input type="hidden" name="subscriberId" value={subscriberId} />
      <input type="hidden" name="day" value={day} />
      {covered ? <input type="hidden" name="remove" value="1" /> : null}
      {coveredAt && !stale ? (
        <p className="text-sm text-green-700">
          В основном заказе с {coveredClock}. В 21:01 эти количества не повторятся.
        </p>
      ) : null}
      {stale ? (
        <p className="text-sm text-amber-700">
          После отметки количество выросло. В 21:01 уйдёт только новая разница, пока отметка не обновлена.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Если заказ уже отправлен в пекарню вместе с основным, эти количества не повторятся в вечернем письме.
          Новая прибавка после кнопки вечером всё равно уйдёт.
        </p>
      )}
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending
          ? "Сохраняю…"
          : covered
            ? "Вернуть в вечернее письмо"
            : stale
              ? "Новые количества тоже в основной заказ"
              : "Уже в основном заказе"}
      </Button>
      {state && !state.ok ? <p className="text-sm text-destructive">{state.error}</p> : null}
      {state?.ok ? <p className="text-sm text-green-700">{state.message}</p> : null}
    </form>
  )
}
