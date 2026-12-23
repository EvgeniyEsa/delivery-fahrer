import { isAmazonSender } from "./amazon-forward.ts"
import { mailboxAddress, PRINTEN_MAILBOX, type ListedLetter } from "./mailbox.ts"

export const PRINTEN_MAIL_ADDRESS = mailboxAddress(PRINTEN_MAILBOX)

function senderAddress(from: string) {
  return (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase()
}

function senderDomain(from: string) {
  const address = senderAddress(from)
  return address.split("@")[1]?.split(/[\s>,]/)[0] ?? ""
}

export function isEbaySender(from: string) {
  const domain = senderDomain(from)
  if (!domain || domain.includes("..")) return false
  return domain === "ebay.com" || domain.endsWith(".ebay.com") || /(^|\.)ebay\.[a-z.]+$/.test(domain)
}

function mentionsTaras(value: string) {
  return value.toLowerCase().includes(PRINTEN_MAIL_ADDRESS)
}

export function letterForTaras(letter: { from: string; to: string; folder?: string }) {
  if (letter.folder === "sent") return mentionsTaras(letter.from)
  if (!mentionsTaras(letter.to) && !mentionsTaras(letter.from)) return false
  if (isEbaySender(letter.from) || isAmazonSender(letter.from)) return false
  return true
}

export function lettersForTaras<T extends { from: string; to: string; folder?: string }>(letters: T[]) {
  return letters.filter((letter) => letterForTaras(letter))
}

export function tarasUnreadCount(letters: Pick<ListedLetter, "from" | "to" | "folder" | "unread">[]) {
  return letters.filter((letter) => letter.folder !== "sent" && letter.unread && letterForTaras(letter)).length
}

export { printenMailBadgeText } from "./mail-icon-badge.ts"
