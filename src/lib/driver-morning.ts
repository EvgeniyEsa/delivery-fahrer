export const DRIVER_FIRST_NAME = "Evgeniy"

const QUOTES = [
  "Heute wird ein guter Tag.",
  "Du schaffst das. Ein Halt nach dem anderen.",
  "Ruhig starten. Der Morgen gehört dir.",
  "Pünktlich los, und der Tag bleibt leicht.",
  "Ein freundliches Wort an der Tür macht den Weg kürzer.",
  "Heute läuft die Tour. Du bist bereit.",
  "Klein anfangen, gut ankommen.",
  "Du bringst den Menschen das Frühstück. Das ist etwas Schönes.",
  "Atme durch. Dann geht es los.",
  "Heute ist ein Tag, an dem alles klappt.",
  "Schritt für Schritt, und der Tag wird leicht.",
  "Wer früh beginnt, hat den Tag auf seiner Seite.",
  "Gute Laune steckt an. Fang bei dir an.",
  "Die Straße ist frei. Du auch.",
  "Heute darfst du stolz auf deine Runde sein.",
  "Ein Lächeln zuerst, dann der nächste Halt.",
]

export function morningQuote(day: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return QUOTES[0]
  const date = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  const start = Date.UTC(Number(match[1]), 0, 1)
  const index = Math.floor((date - start) / 86_400_000)
  return QUOTES[(index + QUOTES.length) % QUOTES.length] ?? QUOTES[0]
}

export function berlinClock(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? ""
  const hour = Number(value("hour"))
  return {
    weekday: value("weekday"),
    minutes: (hour === 24 ? 0 : hour) * 60 + Number(value("minute")),
  }
}

export function deadlineMinutes(weekday: string) {
  return weekday === "Sat" || weekday === "Sun" ? 8 * 60 + 30 : 7 * 60
}

export function punctualPoints(date: Date) {
  const clock = berlinClock(date)
  return clock.minutes <= deadlineMinutes(clock.weekday) ? 1 : 0
}

export function morningGreeting(date: Date, name = DRIVER_FIRST_NAME) {
  const clock = berlinClock(date)
  if (clock.minutes < 11 * 60) return `Guten Morgen, ${name}.`
  if (clock.minutes < 17 * 60) return `Guten Tag, ${name}.`
  return `Guten Abend, ${name}.`
}
