"use client"

import { useActionState, useEffect, useState, useTransition } from "react"

import { removeB2bAccess, saveB2bAccess, type PasswordState } from "@/app/(dashboard)/b2b-access/actions"
import { saveCabinetBakery } from "@/app/(dashboard)/b2c-access/actions"
import { clientMatchesQuery } from "@/lib/b2c-client-search"
import { cabinetPortalHref } from "@/lib/cabinet-portal-href"
import { portalAccessCopy } from "@/lib/portal-access-copy"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

export type B2bAccessClient = {
  id: string
  name: string
  address: string
  addresses?: string[]
  login: string
  password: string
  hasPassword: boolean
  href: string
  guide?: string
  ready?: boolean
  bakery?: "" | "Heidbüchel" | "Moss" | "Kockartz"
  needsPortal?: boolean
  portalBakery?: "" | "Heidbüchel" | "Moss" | "Kockartz"
  note?: string
  lookupOnly?: boolean
}

export function B2bPasswordBoard({
  clients,
  directory,
  saveAccess = saveB2bAccess,
  removeAccess = removeB2bAccess,
  removeFromAbo,
}: {
  clients: B2bAccessClient[]
  directory?: B2bAccessClient[]
  saveAccess?: typeof saveB2bAccess
  removeAccess?: typeof removeB2bAccess
  removeFromAbo?: typeof removeB2bAccess
}) {
  const [query, setQuery] = useState("")
  const needle = query.trim()
  const pool = directory ?? clients
  const visible = needle
    ? pool.filter((client) =>
        clientMatchesQuery(needle, [client.name, client.address, ...(client.addresses ?? []), client.login, client.note ?? ""]),
      )
    : clients

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm">
        Поиск клиента
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Имя, адрес или почта"
          className="h-11"
        />
      </label>
      {needle ? (
        <p className="text-sm text-muted-foreground">
          {visible.length === 0 ? "Никого не нашли." : `Найдено: ${visible.length}`}
        </p>
      ) : null}
      {visible.map((client) =>
        client.lookupOnly ? (
          <LookupCard key={client.id} client={client} />
        ) : (
          <PasswordCard
            key={client.id}
            client={client}
            saveAccess={saveAccess}
            removeAccess={removeAccess}
            removeFromAbo={removeFromAbo}
          />
        ),
      )}
    </div>
  )
}

function LookupCard({ client }: { client: B2bAccessClient }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border bg-card p-4">
      <div className="font-medium">{client.name}</div>
      {client.note ? <div className="text-sm text-muted-foreground">{client.note}</div> : null}
      {client.login ? <div className="text-sm">{client.login}</div> : null}
    </div>
  )
}

function PasswordCard({
  client,
  saveAccess,
  removeAccess,
  removeFromAbo,
}: {
  client: B2bAccessClient
  saveAccess: typeof saveB2bAccess
  removeAccess: typeof removeB2bAccess
  removeFromAbo?: typeof removeB2bAccess
}) {
  const [state, save, pending] = useActionState(saveAccess, null)
  const [login, setLogin] = useState(client.login)
  const [password, setPassword] = useState(client.password)
  const [copied, setCopied] = useState<"link" | "card" | "no" | "">("")
  const [guide, setGuide] = useState(client.guide ?? "")
  const [portalBakery, setPortalBakery] = useState(client.portalBakery ?? "")
  const portalHref = cabinetPortalHref(client.href)
  useEffect(() => {
    setLogin(client.login)
    setPassword(client.password)
    setGuide(client.guide ?? "")
    setCopied("")
  }, [client.id])
  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border p-4 ${
        client.ready
          ? "border-[#e4d8c4] bg-[#f6f1e6] dark:border-[#4d463c] dark:bg-[#35312b]"
          : "bg-card"
      }`}
    >
      <form action={save} className="flex flex-col gap-3">
        <input type="hidden" name="subscriberId" value={client.id} />
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="font-medium">{client.name}</div>
            {client.note ? <div className="text-sm text-muted-foreground">{client.note}</div> : null}
            {client.addresses && client.addresses.length > 1 ? (
              <ul className="text-sm text-muted-foreground">
                {client.addresses.map((address) => (
                  <li key={address}>{address}</li>
                ))}
              </ul>
            ) : client.address ? (
              <div className="text-sm text-muted-foreground">{client.address}</div>
            ) : null}
            {client.addresses && client.addresses.length > 1 ? (
              <p className="text-sm text-muted-foreground">Один кабинет. В заказе можно переключить адрес.</p>
            ) : null}
            <div className="text-sm">{client.hasPassword ? "Пароль задан" : "Пароля ещё нет"}</div>
          </div>
          {portalHref ? (
            <a
              href={portalHref}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: "outline" }), "shrink-0")}
            >
              Открыть портал
            </a>
          ) : null}
        </div>
        {client.bakery !== undefined ? <CabinetBakeryPicker subscriberId={client.id} bakery={client.bakery} /> : null}
        {client.needsPortal ? (
          <PortalBakeryChoice bakery={portalBakery} onChoose={setPortalBakery} />
        ) : null}
        <label className="flex flex-col gap-1.5 text-sm">
          Почта или имя для входа
          <Input
            name="login"
            type="text"
            autoComplete="off"
            value={login}
            onChange={(event) => setLogin(event.target.value)}
            className="h-11"
            required
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          Пароль
          <Input
            name="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="off"
            className="h-11"
            placeholder={client.hasPassword ? "Оставьте пустым, чтобы не менять" : "Минимум 8 знаков"}
          />
        </label>
        {client.hasPassword && !client.password ? (
          <p className="text-sm text-muted-foreground">
            Этот пароль задан, но его текст раньше не сохранялся. Введите его ещё раз и нажмите «Сохранить», чтобы он остался на карточке.
          </p>
        ) : null}
        {portalHref ? (
          <a
            href={portalHref}
            target="_blank"
            rel="noreferrer"
            className="break-all text-sm text-primary underline underline-offset-4"
          >
            {portalHref}
          </a>
        ) : null}
        {client.needsPortal || !portalHref ? (
          <p className="text-sm text-muted-foreground">
            {client.needsPortal
              ? "Страницы заказа нет. Почта и пароль подходят, но после входа открывать нечего. Нажмите «Сохранить», и страница заказа создастся."
              : "Страницы заказа нет. Почта и пароль подходят, но после входа открывать нечего."}
          </p>
        ) : null}
        <details key={`guide-${client.id}`} className="text-sm">
          <summary className="cursor-pointer">Как пользоваться</summary>
          <textarea
            name="guide"
            value={guide}
            onChange={(event) => setGuide(event.target.value)}
            rows={4}
            className="mt-2 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </details>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setPassword(createPassword())}>
            Сгенерировать
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              copyText(
                portalAccessCopy({
                  href: portalHref,
                  login,
                  password: password || client.password,
                  guide,
                }),
                "link",
                setCopied,
              )
            }
          >
            {copied === "link" ? "Ссылка скопирована" : "Копировать ссылку"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              copyText(
                portalAccessCopy({
                  href: portalHref,
                  login,
                  password: password || client.password,
                  guide,
                }),
                "card",
                setCopied,
              )
            }
          >
            {copied === "card" ? "Скопировано" : "Копировать"}
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Сохраняю…" : "Сохранить"}
          </Button>
        </div>
        {copied === "no" ? <p className="text-sm text-destructive">Не удалось скопировать.</p> : null}
        <Status state={state} />
      </form>
      {client.hasPassword ? <RemoveButton subscriberId={client.id} removeAccess={removeAccess} /> : null}
      {removeFromAbo ? (
        <RemoveFromAboButton subscriberId={client.id} name={client.name} removeFromAbo={removeFromAbo} />
      ) : null}
    </div>
  )
}

const CABINET_BAKERIES = ["Heidbüchel", "Moss", "Kockartz"] as const

function PortalBakeryChoice({
  bakery,
  onChoose,
}: {
  bakery: string
  onChoose: (bakery: (typeof CABINET_BAKERIES)[number]) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">Пекарня для страницы заказа</p>
      <input type="hidden" name="bakery" value={bakery} />
      <div className="flex flex-wrap gap-2">
        {CABINET_BAKERIES.map((name) => (
          <Button
            key={name}
            type="button"
            variant={bakery === name ? "default" : "outline"}
            onClick={() => onChoose(name)}
          >
            {name}
          </Button>
        ))}
      </div>
    </div>
  )
}

function CabinetBakeryPicker({ subscriberId, bakery }: { subscriberId: string; bakery: string }) {
  const [current, setCurrent] = useState(bakery)
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()

  function choose(next: (typeof CABINET_BAKERIES)[number]) {
    setError("")
    startTransition(async () => {
      const result = await saveCabinetBakery(subscriberId, next)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setCurrent(next)
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">Сначала показывать</p>
      <div className="flex flex-wrap gap-2">
        {CABINET_BAKERIES.map((name) => (
          <Button
            key={name}
            type="button"
            variant={current === name ? "default" : "outline"}
            disabled={pending}
            onClick={() => choose(name)}
          >
            {name}
          </Button>
        ))}
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}

function RemoveButton({
  subscriberId,
  removeAccess,
}: {
  subscriberId: string
  removeAccess: typeof removeB2bAccess
}) {
  const [state, remove, pending] = useActionState(removeAccess, null)

  return (
    <form action={remove}>
      <input type="hidden" name="subscriberId" value={subscriberId} />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Убираю…" : "Убрать пароль"}
      </Button>
      <Status state={state} />
    </form>
  )
}

function RemoveFromAboButton({
  subscriberId,
  name,
  removeFromAbo,
}: {
  subscriberId: string
  name: string
  removeFromAbo: typeof removeB2bAccess
}) {
  const [state, remove, pending] = useActionState(removeFromAbo, null)

  return (
    <form
      action={remove}
      onSubmit={(event) => {
        if (!window.confirm(`Убрать ${name} из або? С маршрута пропадёт, корзина и даты останутся.`)) {
          event.preventDefault()
        }
      }}
    >
      <input type="hidden" name="subscriberId" value={subscriberId} />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Убираю…" : "Убрать из або"}
      </Button>
      <Status state={state} />
    </form>
  )
}

function Status({ state }: { state: PasswordState }) {
  if (!state) return null
  if (state.ok) return <p className="text-sm text-green-700">{state.message}</p>
  return <p className="text-sm text-destructive">{state.error}</p>
}

function copyText(value: string, kind: "link" | "card", setCopied: (value: "link" | "card" | "no" | "") => void) {
  if (copyWithCommand(value)) {
    setCopied(kind)
    return
  }
  const writing = navigator.clipboard?.writeText(value)
  if (!writing) {
    setCopied("no")
    return
  }
  writing.then(
    () => setCopied(kind),
    () => setCopied("no"),
  )
}

function createPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
  const bytes = new Uint8Array(10)
  crypto.getRandomValues(bytes)
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("")
}

function copyWithCommand(value: string) {
  const field = document.createElement("textarea")
  field.value = value
  field.setAttribute("readonly", "")
  field.style.position = "fixed"
  field.style.left = "-9999px"
  document.body.appendChild(field)
  field.focus()
  field.select()
  let copied = false
  try {
    copied = document.execCommand("copy")
  } catch {
    copied = false
  }
  field.remove()
  return copied
}
