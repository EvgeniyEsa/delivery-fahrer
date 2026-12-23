"use client"

import { useActionState } from "react"

import { saveClientSettings, type ClientSettingsState } from "@/app/client-settings-actions"
import { Button } from "@/components/ui/button"
import type { ClientBilling } from "@/lib/client-billing"

export function ClientSettingsForm({
  token,
  base,
  billing,
}: {
  token: string
  base: "/abo" | "/order"
  billing: ClientBilling
}) {
  const [state, action, pending] = useActionState(saveClientSettings, null)

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="base" value={base} />
      <label className="flex flex-col gap-1 text-sm">
        Name
        <input
          name="contact"
          defaultValue={billing.contact}
          required
          className="h-11 rounded-lg border bg-background px-3"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Firmenname
        <input
          name="company"
          defaultValue={billing.company}
          className="h-11 rounded-lg border bg-background px-3"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Lieferadresse
        <textarea
          name="deliveryAddress"
          defaultValue={billing.deliveryAddress}
          required
          rows={3}
          className="rounded-lg border bg-background px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Rechnungsadresse
        <textarea
          name="billingAddress"
          defaultValue={billing.billingAddress}
          rows={3}
          placeholder="Leer lassen, wenn die Lieferadresse gilt."
          className="rounded-lg border bg-background px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Telefon
        <input name="phone" defaultValue={billing.phone} className="h-11 rounded-lg border bg-background px-3" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        E-Mail
        <input
          name="email"
          type="email"
          defaultValue={billing.email}
          className="h-11 rounded-lg border bg-background px-3"
        />
      </label>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="font-medium">Rechnung an</legend>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" name="recipient" value="person" defaultChecked={billing.recipient !== "company"} />
          Meinen Namen
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" name="recipient" value="company" defaultChecked={billing.recipient === "company"} />
          Die Firma
        </label>
      </fieldset>
      <Button type="submit" className="h-11" disabled={pending}>
        {pending ? "Speichern…" : "Speichern"}
      </Button>
      {state?.ok ? <p className="text-sm">Gespeichert. Die nächste Rechnung verwendet diese Angaben.</p> : null}
      {state && !state.ok ? <p className="text-sm text-destructive">{state.error}</p> : null}
    </form>
  )
}

export type { ClientSettingsState }
