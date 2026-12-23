import { bakeryMailRows } from "@/lib/bakery-order-mail"
import { listB2bPasswords } from "@/lib/b2b-passwords"
import { HUBSPOT_CONTACTS } from "@/lib/hubspot-contacts"
import { collectMailAddressHints, type MailAddressHint } from "@/lib/mail-address-hints"
import { MAILBOX_USERS } from "@/lib/mailbox"
import { loadLetters } from "@/lib/mailbox-read"
import { listSubscribers } from "@/lib/subscribers"

export async function loadMailAddressHints(): Promise<MailAddressHint[]> {
  const [subscribers, passwords, bakeries, letterLists] = await Promise.all([
    listSubscribers(),
    listB2bPasswords(),
    bakeryMailRows(new Date()),
    Promise.all(MAILBOX_USERS.map((user) => loadLetters(user, process.env, "inbox"))),
  ])
  const clients = [
    ...subscribers.map((subscriber) => ({
      name: subscriber.name,
      email: subscriber.email || passwords[subscriber.id]?.login || "",
    })),
    ...HUBSPOT_CONTACTS.map((contact) => ({ name: contact.name, email: contact.email })),
    ...Object.values(passwords).map((record) => ({ name: record.login, email: record.login })),
  ]
  const partners = bakeries.map((row) => ({ name: row.bakery, email: row.email }))
  const letters = letterLists.flatMap((letters) => letters ?? [])
  return collectMailAddressHints({ clients, partners, letters })
}
