import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { mailAppKeepsMailboxes } from "./mail-close.ts"
import {
  OFFICE_ADMIN_HOME,
  OFFICE_MAIL_HOME,
  officeAfterLogin,
  officeFingerprintHref,
  officeLoginHref,
  officeLoginNext,
  officeMailReturn,
} from "./office-mail-return.ts"

const mailManifest = readFileSync(new URL("../../public/mail.webmanifest", import.meta.url), "utf8")
const officeManifest = readFileSync(new URL("../../public/office.webmanifest", import.meta.url), "utf8")
const printenManifest = readFileSync(new URL("../../public/printen.webmanifest", import.meta.url), "utf8")
const mailPage = readFileSync(new URL("../app/(dashboard)/mail/page.tsx", import.meta.url), "utf8")
const mailLayout = readFileSync(new URL("../app/(dashboard)/mail/layout.tsx", import.meta.url), "utf8")
const dashboardLayout = readFileSync(new URL("../app/(dashboard)/layout.tsx", import.meta.url), "utf8")
const officeLayout = readFileSync(new URL("../app/office/layout.tsx", import.meta.url), "utf8")
const printenLayout = readFileSync(new URL("../app/printen/layout.tsx", import.meta.url), "utf8")
const loginPage = readFileSync(new URL("../app/office/login/page.tsx", import.meta.url), "utf8")
const fingerprintPage = readFileSync(new URL("../app/office/fingerprint/page.tsx", import.meta.url), "utf8")
const loginForm = readFileSync(new URL("../components/office-login-form.tsx", import.meta.url), "utf8")
const fingerprintForm = readFileSync(new URL("../components/office-fingerprint-form.tsx", import.meta.url), "utf8")
const session = readFileSync(new URL("./office-session.ts", import.meta.url), "utf8")
const actions = readFileSync(new URL("../app/office/actions.ts", import.meta.url), "utf8")
const proxy = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8")
const mailClose = readFileSync(new URL("../components/mail-close.tsx", import.meta.url), "utf8")
const printenMail = readFileSync(new URL("../app/printen/mail/page.tsx", import.meta.url), "utf8")

describe("office mail return", () => {
  it("treats only the office mailbox path as a mail return", () => {
    assert.equal(officeMailReturn("/mail"), OFFICE_MAIL_HOME)
    assert.equal(officeMailReturn("/mail/"), OFFICE_MAIL_HOME)
    assert.equal(officeMailReturn("/mail/attachment"), OFFICE_MAIL_HOME)
    assert.equal(officeMailReturn("/dashboard"), null)
    assert.equal(officeMailReturn("/printen/mail"), null)
    assert.equal(officeMailReturn("/office/login"), null)
    assert.equal(officeMailReturn("https://evil.example/mail"), null)
    assert.equal(officeMailReturn("//evil.example"), null)
  })

  it("accepts only the mail next value and sends every other login to the dashboard", () => {
    assert.equal(officeLoginNext("/mail"), OFFICE_MAIL_HOME)
    assert.equal(officeLoginNext(["/mail"]), OFFICE_MAIL_HOME)
    assert.equal(officeLoginNext("/dashboard"), null)
    assert.equal(officeLoginNext("/printen/mail"), null)
    assert.equal(officeLoginNext("https://evil.example"), null)
    assert.equal(officeLoginNext("//evil.example/mail"), null)
    assert.equal(officeAfterLogin("/mail"), OFFICE_MAIL_HOME)
    assert.equal(officeAfterLogin(null), OFFICE_ADMIN_HOME)
    assert.equal(officeLoginHref("/mail"), "/office/login?next=/mail")
    assert.equal(officeLoginHref(null), "/office/login")
    assert.equal(officeFingerprintHref("/mail"), "/office/fingerprint?next=/mail")
    assert.equal(officeFingerprintHref(null), "/office/fingerprint")
  })
})

describe("mail-only web manifest", () => {
  it("starts the mail icon at the office mailboxes and does not name the admin or Printen", () => {
    const manifest = JSON.parse(mailManifest) as {
      name: string
      short_name: string
      start_url: string
      id: string
      scope: string
      display: string
    }
    assert.equal(manifest.name, "Почта")
    assert.equal(manifest.short_name, "Почта")
    assert.equal(manifest.start_url, "/mail")
    assert.equal(manifest.id, "/mail")
    assert.equal(manifest.scope, "/")
    assert.equal(manifest.display, "standalone")
    assert.equal(mailManifest.includes("Админка"), false)
    assert.equal(mailManifest.includes("/office/login"), false)
    assert.equal(mailManifest.includes("Printen"), false)
    assert.equal(mailManifest.includes("taras"), false)
  })

  it("keeps the admin and Printen manifests on their own start pages", () => {
    const office = JSON.parse(officeManifest) as { name: string; start_url: string }
    const printen = JSON.parse(printenManifest) as { name: string; start_url: string }
    assert.equal(office.name, "Админка")
    assert.equal(office.start_url, "/office/login")
    assert.equal(printen.name, "Printen")
    assert.equal(printen.start_url, "/printen")
  })

  it("links the mail manifest on the office mailbox page and leaves admin and Printen unchanged", () => {
    assert.match(mailLayout, /manifest:\s*"\/mail\.webmanifest"/)
    assert.match(mailLayout, /title:\s*"Почта"/)
    assert.match(mailPage, /title:\s*"Почта"/)
    assert.match(dashboardLayout, /manifest:\s*"\/office\.webmanifest"/)
    assert.match(officeLayout, /manifest:\s*"\/office\.webmanifest"/)
    assert.match(printenLayout, /manifest:\s*"\/printen\.webmanifest"/)
    assert.equal(printenMail.includes("mail.webmanifest"), false)
  })
})

describe("mail login stays on the mailboxes", () => {
  it("sends a logged-out mailbox visit to office login with a mail return", () => {
    assert.match(proxy, /x-office-path/)
    assert.match(proxy, /\/mail/)
    assert.match(session, /officeLoginHref/)
    assert.match(session, /officeReturnFromRequest/)
    assert.match(loginPage, /officeLoginNext/)
    assert.match(loginPage, /officeAfterLogin/)
    assert.match(loginPage, /mail\.webmanifest/)
  })

  it("returns password and fingerprint login to mail when the visit came from mail", () => {
    assert.match(loginForm, /afterLogin/)
    assert.match(loginForm, /window\.location\.assign\(afterLogin\)/)
    assert.equal(loginForm.includes('window.location.assign("/dashboard")'), false)
    assert.match(fingerprintForm, /afterLogin/)
    assert.match(fingerprintForm, /window\.location\.assign\(afterLogin\)/)
    assert.equal(fingerprintForm.includes('window.location.assign("/dashboard")'), false)
    assert.match(fingerprintPage, /officeLoginNext/)
    assert.match(actions, /officeLoginHref/)
  })

  it("keeps the installed mail window on the mailboxes instead of closing into the admin", () => {
    assert.equal(mailAppKeepsMailboxes(true, "/mail.webmanifest"), true)
    assert.equal(mailAppKeepsMailboxes(true, "/office.webmanifest"), false)
    assert.equal(mailAppKeepsMailboxes(false, "/mail.webmanifest"), false)
    assert.match(mailClose, /mailAppKeepsMailboxes/)
    assert.match(mailClose, /display-mode: standalone/)
    assert.match(mailPage, /MailClose/)
  })
})
