"use server"

import { loadConversation } from "@/lib/mailbox-read"
import { PRINTEN_MAILBOX } from "@/lib/mailbox"
import { hasOfficeSession } from "@/lib/office-session"
import { tarasUnreadCount } from "@/lib/printen-mail"
import { hasPrintenSession } from "@/lib/printen-session"

export async function printenMailUnread(): Promise<number | null> {
  if (!(await hasPrintenSession()) && !(await hasOfficeSession())) return null
  const letters = await loadConversation(PRINTEN_MAILBOX, process.env, "inbox")
  if (!letters) return null
  return tarasUnreadCount(letters)
}
