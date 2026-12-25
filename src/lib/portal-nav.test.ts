import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { isBioBrotchen } from "./portal-bio-brotchen.ts"

const root = new URL("../", import.meta.url)

function source(path: string) {
  return readFileSync(new URL(path, root), "utf8")
}

describe("customer portal menu icons", () => {
  it("keeps the word beside each icon", () => {
    const menu = source("components/order-documents-menu.tsx")
    const tour = source("components/portal-tour-button.tsx")
    const logout = source("components/portal-menu-logout.tsx")
    const login = source("components/b2b-login-form.tsx")
    assert.match(menu, /Settings/)
    assert.match(menu, /Einstellungen/)
    assert.match(menu, /Receipt/)
    assert.match(menu, /Alle Rechnungen/)
    assert.match(tour, /ArrowRight/)
    assert.match(tour, /Tour zeigen/)
    assert.match(logout, /LogOut/)
    assert.match(logout, /Abmelden/)
    assert.match(login, /LogIn/)
    assert.match(login, /Anmelden/)
    assert.match(menu, /aria-label=\{label\}/)
    assert.match(tour, /aria-label="Tour zeigen"/)
    assert.match(login, /aria-label="Anmelden"/)
    assert.match(menu, /portalWhatsAppHref/)
    assert.match(menu, /whatsappHref/)
    assert.match(menu, /WhatsApp/)
    assert.match(menu, /aria-label="WhatsApp"/)
    assert.match(menu, /hidden md:inline-flex/)
  })

  it("moves the existing WhatsApp button into the desktop menu and keeps it on the phone", () => {
    const order = source("app/order/[token]/page.tsx")
    const abo = source("app/abo/[token]/page.tsx")
    const button = source("components/order-whatsapp.tsx")
    const href = source("lib/order-whatsapp.ts")
    assert.match(order, /whatsappHref=\{orderWhatsAppHref/)
    assert.match(abo, /whatsappHref=\{orderWhatsAppHref/)
    assert.match(order, /<OrderWhatsApp/)
    assert.match(abo, /<OrderWhatsApp/)
    assert.match(button, /md:hidden/)
    assert.match(href, /OWNER_WHATSAPP/)
    assert.match(href, /portalWhatsAppHref/)
  })

  it("moves the portal logout down beside Bio Brötchen on a wide screen", () => {
    assert.equal(isBioBrotchen("Bio Brötchen"), true)
    assert.equal(isBioBrotchen("Biobrötchen"), true)
    assert.equal(isBioBrotchen("Brötchen"), false)
    const logout = source("components/portal-menu-logout.tsx")
    const form = source("components/b2b-order-form.tsx")
    const addresses = source("components/b2b-address-orders.tsx")
    assert.match(logout, /data-portal-bio/)
    assert.match(logout, /innerWidth < 768/)
    assert.match(form, /data-portal-bio/)
    assert.match(addresses, /data-portal-bio/)
  })

  it("keeps the phone menu wrapping and the tap targets tall", () => {
    const menu = source("components/order-documents-menu.tsx")
    const layout = source("lib/customer-order-layout.ts")
    assert.match(layout, /flex-wrap/)
    assert.match(layout, /min-h-11|md:flex-col/)
    assert.match(menu, /min-h-11/)
    assert.match(menu, /customerOrderMenu/)
  })
})
