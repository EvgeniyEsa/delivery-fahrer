import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { bakeryOrderTableHtml } from "./bakery-mail-table.ts"
import { combineDayOrderLetter, dayMailTargets } from "./bakery-day-mail.ts"

describe("bakery order mail table", () => {
  it("draws clear Produkt and Menge columns with readable headers", () => {
    const html = bakeryOrderTableHtml([
      { name: "Brötchen", quantity: 10 },
      { name: "Croissant", quantity: 4 },
    ])
    assert.match(html, /<th[^>]*>Produkt<\/th>/)
    assert.match(html, /<th[^>]*>Menge<\/th>/)
    assert.match(html, /Brötchen/)
    assert.match(html, />10</)
    assert.match(html, /Croissant/)
    assert.match(html, />4</)
    assert.equal(html.includes("Preis"), false)
    assert.equal(html.includes("Summe"), false)
  })

  it("aligns the product left and the quantity right", () => {
    const html = bakeryOrderTableHtml([{ name: "Körnerbrot", quantity: 2 }])
    assert.match(html, /<th[^>]*align="left"[^>]*>Produkt<\/th>/)
    assert.match(html, /<th[^>]*align="right"[^>]*>Menge<\/th>/)
    assert.match(html, /<td[^>]*align="left"[^>]*>Körnerbrot<\/td>/)
    assert.match(html, /<td[^>]*align="right"[^>]*>2<\/td>/)
  })

  it("uses padding, borders, and a header fill so the table stays readable", () => {
    const html = bakeryOrderTableHtml([{ name: "Brötchen", quantity: 1 }])
    assert.match(html, /border-collapse:collapse/)
    assert.match(html, /padding:10px 12px/)
    assert.match(html, /border:1px solid #d4d4d8/)
    assert.match(html, /background:#e4e4e7/)
    assert.match(html, /font-weight:700/)
  })

  it("stripes even rows and keeps the header out of that stripe", () => {
    const html = bakeryOrderTableHtml([
      { name: "Eins", quantity: 1 },
      { name: "Zwei", quantity: 2 },
      { name: "Drei", quantity: 3 },
    ])
    const rows = html.split("<tr").slice(1)
    assert.equal(rows.length, 4)
    assert.equal(rows[0]?.includes("background:#e4e4e7"), true)
    assert.equal(rows[0]?.includes("background:#f4f4f5"), false)
    assert.equal(rows[1]?.includes("background:#ffffff"), true)
    assert.equal(rows[2]?.includes("background:#f4f4f5"), true)
    assert.equal(rows[3]?.includes("background:#ffffff"), true)
  })

  it("escapes product names and keeps a long name in the product column", () => {
    const html = bakeryOrderTableHtml([
      { name: `Brot <frisch> & "fein"`, quantity: 7 },
      { name: "Sehr langes Produkt mit Umlauten äöüß", quantity: 12 },
    ])
    assert.match(html, /Brot &lt;frisch&gt; &amp; &quot;fein&quot;/)
    assert.equal(html.includes(`Brot <frisch>`), false)
    assert.match(html, /Sehr langes Produkt mit Umlauten äöüß/)
    assert.match(html, />7</)
    assert.match(html, />12</)
  })

  it("keeps an empty order as a header-only table", () => {
    const html = bakeryOrderTableHtml([])
    assert.match(html, /Produkt/)
    assert.match(html, /Menge/)
    assert.equal(html.includes("<tbody>"), true)
    assert.equal(/<tbody>\s*<\/tbody>/.test(html), true)
  })

  it("puts the same table into the daytime bakery letter and keeps recipients", () => {
    const letter = combineDayOrderLetter(
      [
        {
          bakery: "Heidbüchel",
          sections: [
            {
              day: "2026-12-20",
              lines: [
                { name: "Brötchen", quantity: 10 },
                { name: "Croissant", quantity: 4 },
              ],
            },
          ],
        },
      ],
      "2026-12-19",
      "2026-12-20",
    )
    assert.match(letter.html, /padding:10px 12px/)
    assert.match(letter.html, /<th[^>]*>Produkt<\/th>/)
    assert.match(letter.html, /<td[^>]*align="right"[^>]*>10<\/td>/)
    assert.match(letter.text, /Produkt\tMenge/)
    assert.match(letter.text, /Brötchen\t10/)
    assert.deepEqual(dayMailTargets(["service@baecker-heidbuechel.de"]), {
      to: "bestellungen@broetli.com",
      bcc: ["service@baecker-heidbuechel.de"],
    })
  })

  it("uses the shared table in the per-bakery letter without changing send targets", () => {
    const mail = readFileSync(new URL("./bakery-order-mail.ts", import.meta.url), "utf8")
    const day = readFileSync(new URL("./bakery-day-mail.ts", import.meta.url), "utf8")
    assert.match(mail, /bakeryOrderTableHtml/)
    assert.match(day, /bakeryOrderTableHtml/)
    assert.match(mail, /bakeryDayOrderLetter/)
    assert.match(day, /dayMailTargets\(\[part\.email\]\)/)
    assert.match(day, /combineDayOrderLetter\(\[\{ bakery: part\.bakery/)
    assert.equal(mail.includes(`<table cellpadding="6" cellspacing="0" border="1"`), false)
    assert.equal(day.includes(`<table cellpadding="6" cellspacing="0" border="1"`), false)
  })
})
