"use client"

import { useActionState } from "react"

import { Button } from "@/components/ui/button"
import type { MailboxUser, MailList } from "@/lib/mailbox"

import { markDeleted, markSpam, sendGelesen } from "./actions"

export function GelesenButton({
  user,
  uid,
  list,
  to,
  subject,
  back,
}: {
  user: MailboxUser
  uid: string
  list: MailList
  to: string
  subject: string
  back?: string
}) {
  const [state, action, pending] = useActionState(sendGelesen, null)
  return (
    <form action={action} className="flex items-center gap-3">
      <input type="hidden" name="box" value={user} />
      <input type="hidden" name="folder" value={list} />
      <input type="hidden" name="uid" value={uid} />
      <input type="hidden" name="to" value={to} />
      <input type="hidden" name="subject" value={subject} />
      {back ? <input type="hidden" name="back" value={back} /> : null}
      <Button type="submit" variant="outline" disabled={pending || state?.ok === true || !to}>
        {state?.ok === true ? "Отправлено" : pending ? "Отправляем…" : "Gelesen"}
      </Button>
      {state?.ok === false ? <p className="text-sm text-destructive">{state.error}</p> : null}
    </form>
  )
}

export function SpamButton({
  user,
  uid,
  list,
  back,
}: {
  user: MailboxUser
  uid: string
  list: MailList
  back?: string
}) {
  const [state, action, pending] = useActionState(markSpam, null)
  return (
    <form action={action} className="flex items-center gap-3">
      <input type="hidden" name="box" value={user} />
      <input type="hidden" name="folder" value={list} />
      <input type="hidden" name="uid" value={uid} />
      {back ? <input type="hidden" name="back" value={back} /> : null}
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Убираем…" : "Спам"}
      </Button>
      {state?.ok === false ? <p className="text-sm text-destructive">{state.error}</p> : null}
    </form>
  )
}

export function DeleteButton({
  user,
  uid,
  list,
  back,
}: {
  user: MailboxUser
  uid: string
  list: MailList
  back?: string
}) {
  const [state, action, pending] = useActionState(markDeleted, null)
  return (
    <form action={action} className="flex items-center gap-3">
      <input type="hidden" name="box" value={user} />
      <input type="hidden" name="folder" value={list} />
      <input type="hidden" name="uid" value={uid} />
      {back ? <input type="hidden" name="back" value={back} /> : null}
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Удаляем…" : "Удалить"}
      </Button>
      {state?.ok === false ? <p className="text-sm text-destructive">{state.error}</p> : null}
    </form>
  )
}
