"use client"

import Link from "next/link"
import { useState } from "react"

import type { DeskCustomer } from "@/lib/desk-orders"

export function DeskCustomerList({
  day,
  customers,
  link,
}: {
  day: string
  customers: DeskCustomer[]
  link: string
}) {
  const [query, setQuery] = useState("")
  const needle = query.trim().toLocaleLowerCase("de")
  const visible = needle
    ? customers.filter((customer) => `${customer.name} ${customer.address}`.toLocaleLowerCase("de").includes(needle))
    : customers

  return (
    <section className="flex flex-col gap-3">
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Name oder Adresse"
        aria-label="Name oder Adresse"
        className="h-11 rounded-lg border bg-background px-3"
      />
      {visible.length === 0 ? (
        <p className="rounded-xl bg-card px-4 py-6 text-sm text-muted-foreground ring-1 ring-foreground/10">Kein Kunde.</p>
      ) : (
        <ul className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          {visible.map((customer) => (
            <li key={customer.id} className="border-t first:border-t-0">
              <Link href={link.replaceAll("{day}", day).replaceAll("{id}", customer.id)} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block font-medium">{customer.name}</span>
                  <span className="block text-sm text-muted-foreground">{customer.address}</span>
                </span>
                {customer.pieces > 0 ? <span className="shrink-0 tabular-nums">{customer.pieces} Stück</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
