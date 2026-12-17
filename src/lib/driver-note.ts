const PHRASES: Record<string, string> = {
  "Пауза: перестала заказывать. Раньше суббота и воскресенье.":
    "Pause: bestellt nicht mehr. Früher Samstag und Sonntag.",
  "Пауза с 12.12.2026 до отдельного сообщения: письмо 07.12.2026, декабрь отменён, в январе напишут дату следующей доставки.":
    "Pause vom 12.12.2026 bis auf Weiteres: Brief vom 07.12.2026, Dezember abgesagt, im Januar nennen sie den nächsten Liefertermin.",
  "Понедельник, Вторник, Среда, Четверг, Пятница, Суббота":
    "Montag, Dienstag, Mittwoch, Donnerstag, Freitag, Samstag",
  "Понедельник, Вторник, Среда, Четверг, Пятница":
    "Montag, Dienstag, Mittwoch, Donnerstag, Freitag",
  "На листе октября нет названий колонок": "Auf dem Oktoberblatt fehlen die Spaltennamen",
  "Телефон на листе обрезан": "Die Telefonnummer auf dem Blatt ist abgeschnitten",
  "Количество иногда меняется": "Die Menge ändert sich manchmal",
  "Заказывает только по звонку": "Bestellt nur nach Anruf",
  "Пятница 4 декабря, разовый заказ": "Freitag, 4. Dezember, einmalige Bestellung",
  "Среда 2 декабря, разовый заказ": "Mittwoch, 2. Dezember, einmalige Bestellung",
  "Только по субботам с 1 июля": "Nur samstags ab 1. Juli",
  "Только 26 и 28 ноября": "Nur am 26. und 28. November",
  "26 декабря без заказа": "26. Dezember ohne Bestellung",
  "До 10 дек, затем с 7 янв": "Bis 10. Dez., danach ab 7. Jan.",
  "Понедельник, Четверг, Суббота": "Montag, Donnerstag, Samstag",
  "Вторник, четверг, суббота": "Dienstag, Donnerstag, Samstag",
  "Раньше суббота и воскресенье": "Früher Samstag und Sonntag",
  "Суббота и воскресенье": "Samstag und Sonntag",
  "Heidbüchel и Kockartz": "Heidbüchel und Kockartz",
  "Тот же клиент, что": "Derselbe Kunde wie",
  "Только 28 ноября": "Nur am 28. November",
  "Только 30 ноября": "Nur am 30. November",
  "1 ноября, один раз": "1. November, einmal",
  "Понедельник и среда": "Montag und Mittwoch",
  "Понедельник–пятница": "Montag–Freitag",
  "Понедельник–суббота": "Montag–Samstag",
  "Вторник–пятница": "Dienstag–Freitag",
  "разовый заказ": "einmalige Bestellung",
  "24 декабря": "24. Dezember",
  "Хальбюхель": "Heidbüchel",
  "Копкарц": "Kockartz",
  "Пекарни": "Bäckereien",
  "Пекарня": "Bäckerei",
  "пекарня": "Bäckerei",
  "Понедельник": "Montag",
  "Воскресенье": "Sonntag",
  "Вторник": "Dienstag",
  "Четверг": "Donnerstag",
  "Пятница": "Freitag",
  "Суббота": "Samstag",
  "суббота": "Samstag",
  "Среда": "Mittwoch",
  "Контакт:": "Kontakt:",
  "один раз": "einmal",
  "ноября": "November",
  "декабря": "Dezember",
  "октября": "Oktober",
  "января": "Januar",
  "январе": "Januar",
  "Пауза": "Pause",
  "Окно": "Zeitfenster",
}

const ORDERED = Object.entries(PHRASES).sort((left, right) => right[0].length - left[0].length)

export function driverNote(comment: string) {
  let text = comment.trim()
  text = text.replace(/\s*Доставка\s+\d+(?:[.,]\d+)?\s*€(?:\s*[×xх]\s*\d+)?\.?/gi, "")
  text = text.replace(/\s*доставка\s+полтора\s+евро\.?/gi, "")
  text = text.replace(/\s*Lieferung\s+\d+(?:[.,]\d+)?\s*€(?:\s*[×xх]\s*\d+)?\.?/gi, "")
  for (const [from, to] of ORDERED) text = text.replaceAll(from, to)
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+\./g, ".")
    .replace(/\.\s*\./g, ".")
    .trim()
}
