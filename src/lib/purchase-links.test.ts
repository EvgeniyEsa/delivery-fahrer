import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  addPurchaseLink,
  emptyPurchaseLinks,
  parsePurchaseLinks,
  removePurchaseLink,
  seedKnownPurchaseLinks,
  updatePurchaseLink,
} from "./purchase-links.ts"

describe("purchase links", () => {
  it("removes a saved shop from the office list", () => {
    const board = readFileSync(new URL("../components/purchase-links.tsx", import.meta.url), "utf8")
    assert.match(board, /removeOfficePurchaseLink/)
    assert.match(board, /startTransition\(async \(\) => \{/)
  })

  it("seeds the shops already used for boxes, license and packing supplies", () => {
    const book = seedKnownPurchaseLinks(emptyPurchaseLinks())
    const again = seedKnownPurchaseLinks(book)
    assert.equal(again.links.length, book.links.length)
    assert.equal(book.links.some((item) => item.url === "https://www.karton.eu/"), true)
    assert.equal(book.links.some((item) => item.url.includes("342x240x74-mm-Faltschachtel")), true)
    assert.equal(book.links.some((item) => item.url.includes("215x155x74-mm-Faltschachtel")), true)
    assert.equal(book.links.some((item) => item.url.includes("305x215x74-mm-Faltschachtel")), true)
    assert.equal(book.links.some((item) => item.url === "https://www.lizenzero.de/"), true)
    assert.equal(book.links.some((item) => item.url === "https://lucid.verpackungsregister.org/"), true)
    assert.equal(book.links.some((item) => item.url === "https://www.amazon.de/dp/B08D4K9DLM"), true)
    assert.equal(book.links.some((item) => item.url === "https://www.amazon.de/dp/B006TE6ITS"), true)
    assert.equal(book.links.some((item) => item.url === "https://www.dhl.de/"), true)
    assert.equal(book.links.some((item) => item.kind === "korobki"), true)
    assert.equal(book.links.some((item) => item.kind === "licenziya"), true)
  })

  it("keeps a custom shop when the known links are seeded again", () => {
    const custom = addPurchaseLink(emptyPurchaseLinks(), {
      id: "custom-1",
      title: "Свой магазин",
      kind: "prochee",
      shop: "Другой",
      url: "https://example.com/shop",
      note: "добавлено вручную",
    })
    const seeded = seedKnownPurchaseLinks(custom)
    assert.equal(seeded.links.some((item) => item.id === "custom-1"), true)
    assert.equal(seeded.links.some((item) => item.id === "shop-karton-eu"), true)
  })

  it("adds a new shop link and strips tracking from the address", () => {
    const book = addPurchaseLink(emptyPurchaseLinks(), {
      id: "link-1",
      title: "Новые коробки",
      kind: "korobki",
      shop: "karton.eu",
      url: "https://www.karton.eu/?utm_source=mail",
      note: "повторный заказ",
    })
    assert.equal(book.links.length, 1)
    assert.equal(book.links[0]?.url, "https://www.karton.eu/")
  })

  it("rejects a broken address and keeps the old book", () => {
    const book = addPurchaseLink(emptyPurchaseLinks(), {
      id: "link-1",
      title: "Коробки",
      kind: "korobki",
      shop: "karton.eu",
      url: "karton.eu",
      note: "",
    })
    assert.deepEqual(book, emptyPurchaseLinks())
  })

  it("rejects an empty title, a script address and an unknown kind", () => {
    const emptyTitle = addPurchaseLink(emptyPurchaseLinks(), {
      id: "link-1",
      title: "  ",
      kind: "korobki",
      shop: "karton.eu",
      url: "https://www.karton.eu/",
      note: "",
    })
    const script = addPurchaseLink(emptyPurchaseLinks(), {
      id: "link-2",
      title: "Коробки",
      kind: "korobki",
      shop: "karton.eu",
      url: "javascript:alert(1)",
      note: "",
    })
    const unknownKind = addPurchaseLink(emptyPurchaseLinks(), {
      id: "link-3",
      title: "Коробки",
      kind: "sklad" as "korobki",
      shop: "karton.eu",
      url: "https://www.karton.eu/",
      note: "",
    })
    assert.deepEqual(emptyTitle, emptyPurchaseLinks())
    assert.deepEqual(script, emptyPurchaseLinks())
    assert.deepEqual(unknownKind, emptyPurchaseLinks())
  })

  it("changes the saved address and can remove a link", () => {
    let book = addPurchaseLink(emptyPurchaseLinks(), {
      id: "link-1",
      title: "Лицензия",
      kind: "licenziya",
      shop: "Lizenzero",
      url: "https://www.lizenzero.de/",
      note: "",
    })
    book = updatePurchaseLink(book, "link-1", { url: "https://www.lizenzero.de/verpackungslizenz-kosten/" })
    assert.equal(book.links[0]?.url, "https://www.lizenzero.de/verpackungslizenz-kosten/")
    book = removePurchaseLink(book, "link-1")
    assert.equal(book.links.length, 0)
  })

  it("leaves the book unchanged when the new address is broken or the id is missing", () => {
    let book = addPurchaseLink(emptyPurchaseLinks(), {
      id: "link-1",
      title: "Лицензия",
      kind: "licenziya",
      shop: "Lizenzero",
      url: "https://www.lizenzero.de/",
      note: "",
    })
    const before = book
    book = updatePurchaseLink(book, "link-1", { url: "lizenzero.de" })
    assert.equal(book.links[0]?.url, "https://www.lizenzero.de/")
    book = updatePurchaseLink(book, "missing", { url: "https://www.lizenzero.de/login/" })
    assert.equal(book.links.length, 1)
    book = removePurchaseLink(book, "missing")
    assert.equal(book.links.length, 1)
    assert.equal(before.links[0]?.id, "link-1")
  })

  it("keeps a valid stored link and drops a broken row", () => {
    const book = parsePurchaseLinks({
      links: [
        {
          id: "keep",
          title: "Коробки",
          kind: "korobki",
          shop: "karton.eu",
          url: "https://www.karton.eu/",
          note: "",
        },
        { id: "", title: "Пусто", kind: "korobki", shop: "x", url: "https://www.karton.eu/", note: "" },
      ],
    })
    assert.equal(book.links.length, 1)
    assert.equal(book.links[0]?.id, "keep")
  })

  it("drops a broken stored book instead of inventing shops", () => {
    assert.deepEqual(parsePurchaseLinks(null), emptyPurchaseLinks())
    assert.deepEqual(parsePurchaseLinks({ links: [{ id: "" }] }), emptyPurchaseLinks())
  })

  it("adds the purchase links tab and keeps the summary table striped", () => {
    const sidebar = readFileSync(new URL("../components/app-sidebar.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/links/page.tsx", import.meta.url), "utf8")
    const board = readFileSync(new URL("../components/purchase-links.tsx", import.meta.url), "utf8")
    assert.match(sidebar, /href: "\/links"/)
    assert.match(sidebar, /Закупки/)
    assert.match(page, /PurchaseLinks/)
    assert.match(board, /summary-zebra/)
  })
})
