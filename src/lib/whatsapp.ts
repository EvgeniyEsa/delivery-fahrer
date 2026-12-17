const GRAPH = "https://graph.facebook.com/v22.0"
const COMPANY_NUMBER = "4924195874000"

export function whatsappReady() {
  return Boolean(process.env.WHATSAPP_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim())
}

export function whatsappRecipient(phone: string) {
  let digits = phone.replace(/\D/g, "")
  if (!digits) return ""
  if (digits.startsWith("00")) digits = digits.slice(2)
  if (digits.startsWith("0")) digits = `49${digits.slice(1)}`
  if (digits.length < 10 || digits.length > 15 || digits === COMPANY_NUMBER) return ""
  return digits
}

export async function sendWhatsAppTemplate(phone: string, template: string, body: string[]) {
  const token = process.env.WHATSAPP_TOKEN?.trim() ?? ""
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() ?? ""
  const name = template.trim()
  if (!token || !phoneId) return { ok: false as const, error: "WhatsApp не подключён." }
  if (!name) return { ok: false as const, error: "Не задан шаблон WhatsApp." }
  const to = whatsappRecipient(phone)
  if (!to) return { ok: false as const, error: "Нет номера WhatsApp." }
  const parameters = body.map((text) => ({ type: "text" as const, text: cleanParam(text) }))
  if (parameters.some((item) => !item.text)) return { ok: false as const, error: "Пустой текст WhatsApp." }

  try {
    const response = await fetch(`${GRAPH}/${phoneId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name,
          language: { code: "de" },
          components: [{ type: "body", parameters }],
        },
      }),
      signal: AbortSignal.timeout(8000),
    })
    const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
    if (!response.ok) {
      return { ok: false as const, error: payload?.error?.message || "WhatsApp не принял сообщение." }
    }
    return { ok: true as const }
  } catch {
    return { ok: false as const, error: "WhatsApp не ответил." }
  }
}

function cleanParam(value: string) {
  return value.replace(/[\n\r\t]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, 200)
}
