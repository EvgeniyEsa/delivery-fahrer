"use client"

import { useState, useTransition } from "react"
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react"

import {
  createPartner,
  reorderPartners,
  saveBakeryEmail,
  updatePartner,
} from "@/app/(dashboard)/bakery/actions"
import { Button } from "@/components/ui/button"
import type { BakeryMailRow } from "@/lib/bakery-order-mail"
import { bakeryFromName, BAKERY_COLOR, type DriverBakery } from "@/lib/product-photos"
import { cn } from "cn"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Partner } from "@/lib/partner-types"

export function PartnerBoard({
  partners,
  rows,
  mailboxReady,
}: {
  partners: Partner[]
  rows: BakeryMailRow[]
  mailboxReady: boolean
}) {
  const emails = Object.fromEntries(rows.map((row) => [row.bakery, row.email])) as Partial<Record<DriverBakery, string>>
  const status = Object.fromEntries(rows.map((row) => [row.bakery, row.status])) as Partial<Record<DriverBakery, string>>
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const signature = partners.map((partner) => `${partner.id}:${partner.position}`).join()
  const [order, setOrder] = useState<string[] | null>(null)
  const [seen, setSeen] = useState(signature)
  if (seen !== signature) {
    setSeen(signature)
    setOrder(null)
  }

  const shown = (order ?? partners.map((partner) => partner.id)).flatMap((id) => {
    const partner = partners.find((item) => item.id === id)
    return partner ? [partner] : []
  })
  const editing = shown.find((partner) => partner.id === editingId) ?? null

  function openNew() {
    setEditingId(null)
    setAdding(true)
  }

  function openEdit(id: string) {
    setAdding(false)
    setEditingId(id)
  }

  function closeForm() {
    setAdding(false)
    setEditingId(null)
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction
    if (target < 0 || target >= shown.length) return
    const next = [...shown]
    const current = next[index]
    const swap = next[target]
    if (!current || !swap) return
    next[index] = swap
    next[target] = current
    const ids = next.map((partner) => partner.id)
    setOrder(ids)
    void reorderPartners(ids)
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>Партнёры</CardTitle>
          <CardDescription>
            Заезд каждый день. Почта, телефон и адрес правятся в карточке.
          </CardDescription>
        </div>
        <Button type="button" variant={adding ? "default" : "outline"} onClick={() => (adding ? closeForm() : openNew())}>
          {adding ? "Закрыть" : "Добавить партнёра"}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {adding ? (
          <PartnerForm
            key="new"
            partner={null}
            emails={emails}
            mailboxReady={mailboxReady}
            onCancel={closeForm}
            onSaved={closeForm}
          />
        ) : null}
        {shown.length === 0 && !adding ? (
          <p className="text-sm text-muted-foreground">Партнёров пока нет.</p>
        ) : null}
        {shown.map((partner, index) => {
          const bakery = bakeryFromName(partner.name)
          const mail = bakery ? emails[bakery] ?? "" : ""
          const open = editing?.id === partner.id
          return (
            <div
              key={partner.id}
              className={cn(
                "flex flex-col gap-3 rounded-lg border px-3 py-3",
                bakery && cn(BAKERY_COLOR[bakery], "text-neutral-950"),
              )}
            >
              <div className="flex items-start gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-foreground text-sm font-medium text-background">
                  {index + 1}
                </span>
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span className="font-medium">{partner.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {[partner.phone, mail || (bakery ? "почты нет" : ""), partner.address].filter(Boolean).join(" · ")}
                  </span>
                  {partner.comment ? <span className="text-xs text-muted-foreground">{partner.comment}</span> : null}
                  {bakery && status[bakery] ? <span className="text-xs text-muted-foreground">{status[bakery]}</span> : null}
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Раньше: ${partner.name}`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ChevronUp />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Позже: ${partner.name}`}
                    disabled={index === shown.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ChevronDown />
                  </Button>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => (open ? closeForm() : openEdit(partner.id))}>
                  {open ? "Закрыть" : "Изменить"}
                </Button>
              </div>
              {open ? (
                <PartnerForm
                  key={partner.id}
                  partner={partner}
                  emails={emails}
                  mailboxReady={mailboxReady}
                  onCancel={closeForm}
                  onSaved={closeForm}
                />
              ) : null}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

function PartnerForm({
  partner,
  emails,
  mailboxReady,
  onCancel,
  onSaved,
}: {
  partner: Partner | null
  emails: Partial<Record<DriverBakery, string>>
  mailboxReady: boolean
  onCancel: () => void
  onSaved: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState(partner?.name ?? "")
  const [phone, setPhone] = useState(partner?.phone ?? "")
  const [address, setAddress] = useState(partner?.address ?? "")
  const [comment, setComment] = useState(partner?.comment ?? "")
  const [email, setEmail] = useState("")
  const [emailBakery, setEmailBakery] = useState<DriverBakery | "">("")
  const bakery = bakeryFromName(name)
  if (bakery !== emailBakery) {
    setEmailBakery(bakery)
    setEmail(bakery ? emails[bakery] ?? "" : "")
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (email.trim() && !bakery) {
      setError("Почта сохраняется для Heidbüchel, Moss или Kockartz.")
      return
    }
    const input = {
      name,
      phone,
      address,
      comment,
    }
    startTransition(async () => {
      const result = partner
        ? await updatePartner(partner.id, input)
        : await createPartner(input)
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (bakery) {
        const mail = await saveBakeryEmail(bakery, email)
        if (!mail.ok) {
          setError(mail.error)
          return
        }
      }
      onSaved()
      if (!partner) {
        setName("")
        setPhone("")
        setAddress("")
        setComment("")
      }
    })
  }

  return (
        <form className="grid gap-3 rounded-lg border bg-background p-3 text-foreground sm:grid-cols-2" onSubmit={submit}>
          <div className="grid gap-1.5">
            <Label htmlFor="partner-name">Имя</Label>
            <Input
              id="partner-name"
              value={name}
              required
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="partner-phone">Телефон</Label>
            <Input
              id="partner-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="partner-email">Почта</Label>
            <Input
              id="partner-email"
              type="email"
              autoComplete="off"
              value={email}
              placeholder="name@bakery.de"
              onChange={(event) => setEmail(event.target.value)}
            />
            {mailboxReady ? null : (
              <p className="text-sm text-destructive">
                Почтовый ящик ещё не подключён. Адрес сохранится, письма уйдут после подключения.
              </p>
            )}
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="partner-address">Адрес</Label>
            <Input
              id="partner-address"
              value={address}
              required
              onChange={(event) => setAddress(event.target.value)}
            />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="partner-comment">Комментарий</Label>
            <textarea
              id="partner-comment"
              value={comment}
              rows={2}
              onChange={(event) => setComment(event.target.value)}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          {error ? <p className="text-sm text-destructive sm:col-span-2">{error}</p> : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              {partner ? "Сохранить" : "Добавить партнёра"}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
              Отмена
            </Button>
          </div>
        </form>
  )
}
