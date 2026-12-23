"use client"

import { useActionState } from "react"

import { deleteWichtigeEntry, saveWichtigeEntry } from "@/app/(dashboard)/finance/actions"
import { PasswordField } from "@/components/password-field"
import { ELSTER_FILE_NAME, WICHTIGE_TITLE, type VaultEntry } from "@/lib/wichtige"

export function WichtigeBoard({
  entries,
  hasCertificate,
}: {
  entries: VaultEntry[]
  hasCertificate: boolean
}) {
  const [saved, saveAction, savePending] = useActionState(saveWichtigeEntry, null)
  return (
    <div data-wichtige-board="" className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{WICHTIGE_TITLE}</h1>
        <p className="text-sm text-muted-foreground">Zertifikat ELSTER und Passwörter der Dienste.</p>
      </header>
      <section data-wichtige-elster="" className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="text-sm font-semibold">ELSTER</h2>
        <p className="pt-1 text-sm text-muted-foreground">{ELSTER_FILE_NAME}</p>
        {hasCertificate ? (
          <a
            href="/finance-file?kind=elster"
            className="mt-3 inline-flex h-11 items-center rounded-lg bg-foreground px-4 text-sm font-medium text-background"
          >
            Zertifikat herunterladen
          </a>
        ) : (
          <p className="pt-3 text-sm text-red-600">Die Zertifikatsdatei liegt noch nicht in Wichtige.</p>
        )}
      </section>
      <section className="overflow-x-auto rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="pb-2 text-sm font-semibold">Passwörter</h2>
        <table className="summary-zebra w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="pb-2 font-medium">Dienst</th>
              <th className="pb-2 font-medium">Login</th>
              <th className="pb-2 font-medium">Passwort</th>
              <th className="pb-2 font-medium">Notiz</th>
              <th className="pb-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <VaultRow key={entry.id} entry={entry} />
            ))}
          </tbody>
        </table>
      </section>
      <form action={saveAction} className="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 md:grid-cols-2">
        <h2 className="text-sm font-semibold md:col-span-2">Dienst hinzufügen</h2>
        <label className="flex flex-col gap-1 text-sm">
          Dienst
          <input name="service" required className="h-11 rounded-lg border px-3" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Login
          <input name="login" className="h-11 rounded-lg border px-3" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Passwort
          <PasswordField name="password" showLabel="Passwort zeigen" hideLabel="Passwort verbergen" autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Notiz
          <input name="note" className="h-11 rounded-lg border px-3" />
        </label>
        {saved?.error ? <p className="text-sm text-red-600 md:col-span-2">{saved.error}</p> : null}
        <button
          type="submit"
          disabled={savePending}
          className="h-11 rounded-lg bg-foreground text-sm font-medium text-background disabled:opacity-60 md:col-span-2"
        >
          Speichern
        </button>
      </form>
    </div>
  )
}

function VaultRow({ entry }: { entry: VaultEntry }) {
  const [saved, saveAction, savePending] = useActionState(saveWichtigeEntry, null)
  return (
    <tr className="border-t align-top">
      <td className="py-2 pr-3" colSpan={5}>
        <form action={saveAction} className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_1fr_auto_auto]">
          <input type="hidden" name="id" value={entry.id} />
          <input name="service" defaultValue={entry.service} required className="h-10 rounded-lg border px-2" aria-label="Dienst" />
          <input name="login" defaultValue={entry.login} className="h-10 rounded-lg border px-2" aria-label="Login" />
          <PasswordField
            name="password"
            defaultValue={entry.password}
            showLabel="Passwort zeigen"
            hideLabel="Passwort verbergen"
            autoComplete="off"
            className="h-10"
          />
          <input name="note" defaultValue={entry.note} className="h-10 rounded-lg border px-2" aria-label="Notiz" />
          <button type="submit" disabled={savePending} className="h-10 rounded-lg px-3 text-sm ring-1 ring-foreground/15">
            Speichern
          </button>
          <button
            type="submit"
            formAction={deleteWichtigeEntry}
            className="h-10 rounded-lg px-3 text-sm text-red-700 ring-1 ring-foreground/15"
          >
            Löschen
          </button>
        </form>
        {saved?.error ? <p className="pt-1 text-sm text-red-600">{saved.error}</p> : null}
      </td>
    </tr>
  )
}
