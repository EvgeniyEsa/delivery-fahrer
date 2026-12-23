import {
  isMailboxUser,
  mailboxAddress,
  MAILBOX_USERS,
  parseCompose,
  type ComposeDraft,
  type ComposeFailure,
} from "./mailbox.ts"

const NOTICE = "Guten Tag,\n\nIhre Nachricht habe ich gelesen.\n\nMit freundlichen Grüßen"

export function gelesenDraft(input: {
  from: string
  to: string
  subject: string
}): { ok: true; draft: ComposeDraft } | ComposeFailure {
  const to = input.to.trim().toLowerCase()
  if (MAILBOX_USERS.some((user) => mailboxAddress(user).toLowerCase() === to)) {
    return { ok: false, error: "Это наш ящик. Знак туда не отправляется." }
  }
  const subject = input.subject.trim()
  const headed = !subject ? "Gelesen" : /^gelesen\b/i.test(subject) ? subject : `Gelesen: ${subject}`
  if (!isMailboxUser(input.from.trim())) return { ok: false, error: "Выберите ящик отправителя." }
  return parseCompose({
    from: input.from,
    to,
    subject: headed,
    body: NOTICE,
  })
}
