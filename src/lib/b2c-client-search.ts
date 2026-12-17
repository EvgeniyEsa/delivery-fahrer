const WORDS: Record<string, string> = {
  сабина: "sabine",
  сабины: "sabine",
  сабину: "sabine",
  райнхард: "reinhard",
  райнхарда: "reinhard",
  райнхардт: "reinhardt",
}

const LETTERS: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "i",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "c",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ы: "y",
  э: "e",
  ю: "ju",
  я: "ja",
  ь: "",
  ъ: "",
}

export function searchFold(value: string) {
  const lowered = value.toLocaleLowerCase("de-DE")
  const words = lowered
    .split(/[^0-9a-zA-Zа-яёäöüß]+/i)
    .filter(Boolean)
    .map((word) => WORDS[word] ?? word)
    .join(" ")
  return [...words].map((letter) => LETTERS[letter] ?? letter).join("").replace(/\s+/g, " ").trim()
}

export function clientMatchesQuery(query: string, fields: string[]) {
  const needle = searchFold(query)
  if (needle.length < 2) return false
  return searchFold(fields.join(" ")).includes(needle)
}

export function activeB2cClients<T extends { segment: string; archived: boolean }>(clients: T[]) {
  return clients.filter((client) => client.segment === "b2c" && !client.archived)
}
