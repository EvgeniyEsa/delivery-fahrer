"use client"

import { useActionState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MAILBOX_USERS, mailboxAddress, type MailboxUser } from "@/lib/mailbox"

import { sendMailboxLetter, type MailSendState } from "./actions"

export function ComposeForm({
  user,
  to = "",
  subject = "",
  body = "",
  lockFrom = false,
  back,
}: {
  user: MailboxUser
  to?: string
  subject?: string
  body?: string
  lockFrom?: boolean
  back?: string
}) {
  const [state, action, pending] = useActionState(sendMailboxLetter, null as MailSendState)
  const router = useRouter()
  const refreshed = useRef<MailSendState>(null)
  useEffect(() => {
    if (state?.ok && refreshed.current !== state) {
      refreshed.current = state
      router.refresh()
    }
  }, [state, router])
  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg border p-4">
      {back ? <input type="hidden" name="back" value={back} /> : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor="mail-from">От кого</Label>
        {lockFrom ? (
          <>
            <input type="hidden" name="from" value={user} />
            <p id="mail-from" className="text-sm">
              {mailboxAddress(user)}
            </p>
          </>
        ) : (
          <select
            id="mail-from"
            name="from"
            defaultValue={user}
            className="h-8 rounded-lg border bg-transparent px-2 text-sm"
          >
            {MAILBOX_USERS.map((name) => (
              <option key={name} value={name}>
                {mailboxAddress(name)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="mail-to">Кому</Label>
          <Input id="mail-to" name="to" type="email" autoComplete="email" required defaultValue={to} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="mail-cc">Копия</Label>
          <Input id="mail-cc" name="cc" type="text" autoComplete="off" placeholder="адрес, адрес" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="mail-bcc">Скрытая копия</Label>
          <Input id="mail-bcc" name="bcc" type="text" autoComplete="off" placeholder="адрес, адрес" />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="mail-subject">Тема</Label>
        <Input id="mail-subject" name="subject" required defaultValue={subject} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="mail-body">Текст</Label>
        <textarea
          id="mail-body"
          name="body"
          required
          rows={8}
          defaultValue={body}
          className="w-full rounded-lg border bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>
      {state?.ok === false ? <p className="text-sm text-destructive">{state.error}</p> : null}
      {state?.ok === true ? <p className="text-sm">Письмо ушло.</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Отправляем…" : "Отправить"}
      </Button>
    </form>
  )
}
