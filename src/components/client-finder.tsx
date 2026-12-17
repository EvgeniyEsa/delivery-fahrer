"use client"

import Link from "next/link"
import { useState } from "react"

export type FinderClient = {
  id: string
  name: string
  address: string
  email: string
  segment: "b2b" | "b2c"
}

export function ClientFinder({
  clients,
  selected,
}: {
  clients: FinderClient[]
  selected: string
}) {
  const [query, setQuery] = useState("")
  const needle = query.trim().toLocaleLowerCase("de-DE")
  const current = clients.find((client) => client.id === selected) ?? null
  const matches =
    needle.length < 2
      ? []
      : clients
          .filter((client) => `${client.name} ${client.address} ${client.email}`.toLocaleLowerCase("de-DE").includes(needle))
          .slice(0, 20)

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Клиент
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Имя, адрес или почта"
          aria-label="Имя, адрес или почта"
          className="h-11 max-w-xl rounded-lg border border-input bg-transparent px-3"
        />
      </label>
      {current ? (
        <p className="text-sm">
          Открыт: {current.name} · {current.segment === "b2b" ? "B2B" : "B2C"}
          {current.address ? ` · ${current.address}` : ""}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Найдите клиента и откройте его накладные.</p>
      )}
      {needle.length >= 2 && matches.length === 0 ? <p className="text-sm">Никого не нашли.</p> : null}
      {matches.length > 0 ? (
        <ul className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          {matches.map((client) => (
            <li key={client.id} className="border-t first:border-t-0">
              <Link href={`/invoices/summary?client=${client.id}`} className="flex flex-col gap-0.5 px-4 py-3">
                <span className="font-medium">
                  {client.name} · {client.segment === "b2b" ? "B2B" : "B2C"}
                </span>
                <span className="text-sm text-muted-foreground">
                  {[client.address, client.email].filter(Boolean).join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
