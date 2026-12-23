import { ClientSettingsForm } from "@/components/client-settings-form"
import { OrderDocumentsMenu } from "@/components/order-documents-menu"
import { emptyClientBilling, invoiceRecipientName, readClientBilling } from "@/lib/client-billing"
import { customerOrderShell } from "@/lib/customer-order-layout"
import type { Subscriber } from "@/lib/subscriber-types"

export async function ClientSettingsPage({
  token,
  base,
  subscriber,
}: {
  token: string
  base: "/abo" | "/order"
  subscriber: Subscriber
}) {
  const saved = await readClientBilling(subscriber.id)
  const billing = saved ?? emptyClientBilling(subscriber)
  const recipient = invoiceRecipientName(subscriber.name, billing)

  return (
    <main className={customerOrderShell}>
      <OrderDocumentsMenu token={token} base={base} current="einstellungen" />
      <div className="flex min-w-0 w-full max-w-2xl flex-1 flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Einstellungen</h1>
          <p className="text-sm text-muted-foreground">
            Hier stehen Lieferadresse, Firma und die Angaben für die Rechnung. Die nächste Rechnung geht an {recipient}.
          </p>
        </div>
        <ClientSettingsForm token={token} base={base} billing={billing} />
      </div>
    </main>
  )
}
