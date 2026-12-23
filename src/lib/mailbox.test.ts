import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  buildMailView,
  classifyFile,
  composeHref,
  folderLine,
  mailCopyFields,
  parseCompose,
  parseCopyList,
  prepareSubmission,
  SUBMISSION_PORT,
  hideSecret,
  emptyInboxText,
  imapFetchDone,
  imapQuote,
  imapTaggedResult,
  literalStep,
  literalWire,
  letterText,
  readableLetter,
  letterFlagged,
  letterWhen,
  starStoreCommand,
  parseListedLetters,
  mailUid,
  MAIL_REFRESH_MS,
  MAILBOX_USERS,
  mailBanner,
  mailboxAddress,
  mailboxPassword,
  PRINTEN_MAILBOX,
  printenMailHref,
  sentCopiesToKeep,
  sentByMailbox,
  printenComposeHref,
  printenReplyHref,
  printenForwardHref,
  printenMailQuery,
  safeMailBack,
  mailboxActionAllowed,
  letterHref,
  mailList,
  mailboxTabHref,
  sentRfc822,
  SENT_FOLDER,
  mxPointsHere,
  parseImapFetch,
  parseImapUnseen,
  parseSnapshot,
  forwardBody,
  forwardHref,
  forwardSubject,
  replyAddress,
  replyBody,
  replySubject,
  selectedMailbox,
  SPAM_FOLDER,
  TRASH_FOLDER,
  sortRows,
  unreadBadge,
  type MailFile,
} from "./mailbox.ts"

function file(patch: Partial<MailFile> = {}): MailFile {
  return {
    folder: "new",
    ageMinutes: 1,
    bytes: 120,
    from: "Bäcker <rechnung@example.com>",
    subject: "Rechnung 12",
    date: "Thu, 17 Dec 2026 09:00:00 +0100",
    readable: true,
    ...patch,
  }
}

describe("invoice mailbox", () => {
  it("keeps a new letter as not yet opened", () => {
    const row = classifyFile(file())
    assert.equal(row.state, "pending")
    assert.equal(row.from, "Bäcker <rechnung@example.com>")
    assert.equal(row.subject, "Rechnung 12")
    assert.equal(row.date, "Thu, 17 Dec 2026 09:00:00 +0100")
    assert.equal(row.folder, "new")
  })

  it("treats an opened letter in cur as already taken", () => {
    const row = classifyFile(file({ folder: "cur" }))
    assert.equal(row.state, "seen")
  })

  it("names a letter without a subject", () => {
    assert.equal(classifyFile(file({ subject: "   " })).subject, "без темы")
  })

  it("marks a fresh tmp file as still being written", () => {
    const row = classifyFile(file({ folder: "tmp", ageMinutes: 14, readable: false }))
    assert.equal(row.state, "writing")
    assert.equal(row.subject, "запись письма не закончилась")
    assert.equal(row.from, "")
  })

  it("marks a tmp file left for 15 minutes as stuck", () => {
    assert.equal(classifyFile(file({ folder: "tmp", ageMinutes: 15 })).state, "stuck")
    assert.equal(classifyFile(file({ folder: "tmp", ageMinutes: 90 })).state, "stuck")
  })

  it("marks a header that cannot be read as broken", () => {
    const row = classifyFile(file({ folder: "cur", readable: false, from: "x", subject: "y" }))
    assert.equal(row.state, "broken")
    assert.equal(row.subject, "заголовок не прочитался")
    assert.equal(row.from, "")
    assert.equal(row.date, "")
  })

  it("puts the newest received and sent letters on top", () => {
    const rows = sortRows([
      classifyFile(file({ subject: "old", at: 1, to: "old@example.com" })),
      classifyFile(file({ subject: "new", at: 30, to: "new@example.com" })),
      classifyFile(file({ subject: "mid", at: 10, to: "mid@example.com" })),
    ])
    assert.deepEqual(
      rows.map((row) => row.subject),
      ["new", "mid", "old"],
    )
    assert.equal(rows[0]?.to, "new@example.com")
  })

  it("says which Maildir folders are missing", () => {
    assert.equal(folderLine({ new: true, cur: false, tmp: true }), "new есть, cur нет, tmp есть")
  })

  it("treats only this server address as the domain mail target", () => {
    assert.equal(mxPointsHere(["104.16.1.1", "95.111.236.145"]), true)
    assert.equal(mxPointsHere(["104.16.1.1"]), false)
    assert.equal(mxPointsHere([]), false)
  })

  it("removes the mailbox password if a login error repeats it", () => {
    assert.equal(hideSecret("denied for secret-value", "secret-value"), "denied for ")
    assert.equal(hideSecret("plain", ""), "plain")
  })

  it("explains an empty inbox only when the list was actually read", () => {
    assert.match(emptyInboxText(false, false), /не загрузился/)
    assert.match(emptyInboxText(true, false), /Cloudflare/)
    assert.equal(emptyInboxText(true, true), "В ящике писем нет.")
  })

  it("warns when the mailbox cannot be read", () => {
    const banner = mailBanner({ sshOk: false, sshError: "вход не удался", mxHere: false, mx: [] })
    assert.equal(banner.tone, "warn")
    assert.match(banner.text, /вход не удался/)
  })

  it("warns that internet mail still goes through Cloudflare", () => {
    const banner = mailBanner({
      sshOk: true,
      sshError: "",
      mxHere: false,
      mx: ["10 route1.mx.cloudflare.net"],
    })
    assert.equal(banner.tone, "warn")
    assert.match(banner.text, /Cloudflare/)
    assert.match(banner.text, /route1\.mx\.cloudflare\.net/)
  })

  it("does not invent a Cloudflare warning when DNS itself failed", () => {
    const banner = mailBanner({ sshOk: true, sshError: "", mxHere: false, mx: [] })
    assert.equal(banner.tone, "warn")
    assert.match(banner.text, /Не удалось проверить/)
    assert.doesNotMatch(banner.text, /Cloudflare/)
  })

  it("reads a mailbox listing and rejects a broken one", () => {
    const parsed = parseSnapshot(
      JSON.stringify({
        folders: { new: true, cur: false, tmp: true },
        files: [
          {
            folder: "new",
            ageMinutes: 2,
            bytes: 40,
            from: "A <a@b.c>",
            subject: "Счёт",
            date: "today",
            readable: true,
          },
        ],
      }),
    )
    assert.equal(parsed?.folders.cur, false)
    assert.equal(parsed?.files[0]?.subject, "Счёт")
    assert.equal(parseSnapshot("не json"), null)
    assert.equal(parseSnapshot(JSON.stringify({ folders: {}, files: [{ folder: "sent" }] })), null)
  })

  it("says the domain points here when an MX address is this server", () => {
    const banner = mailBanner({ sshOk: true, sshError: "", mxHere: true, mx: ["10 mail.example"] })
    assert.equal(banner.tone, "ok")
  })

  it("builds an empty inbox with the Cloudflare warning", () => {
    const view = buildMailView({
      checkedAt: "2026-12-17T12:30:00+01:00",
      sshOk: true,
      sshError: "",
      mx: ["13 route1.mx.cloudflare.net"],
      addresses: ["104.16.1.1"],
      snapshot: { folders: { new: true, cur: true, tmp: true }, files: [] },
    })
    assert.equal(view.rows.length, 0)
    assert.equal(view.mxHere, false)
    assert.equal(view.mailbox, "rechnungen@broetli.com")
    assert.match(view.banner.text, /Cloudflare/)
    assert.equal(view.folderLine, "new есть, cur есть, tmp есть")
  })

  it("lists every broetli mailbox and keeps the rechnungen tab as the default", () => {
    assert.deepEqual(
      [...MAILBOX_USERS],
      ["rechnungen", "info", "evgenii.esaulko", "tarasbulba", "bestellungen"],
    )
    assert.equal(selectedMailbox(undefined), "rechnungen")
    assert.equal(selectedMailbox("nope"), "rechnungen")
    assert.equal(selectedMailbox("evgeniy"), "rechnungen")
    assert.equal(selectedMailbox("saulko"), "rechnungen")
    assert.equal(selectedMailbox("evgeniy.isaulko"), "evgenii.esaulko")
    assert.equal(selectedMailbox("evgenii.esaulko"), "evgenii.esaulko")
    assert.equal(mailboxAddress("evgenii.esaulko"), "evgenii.esaulko@broetli.com")
    assert.equal(mailboxTabHref("rechnungen"), "/mail")
    assert.equal(mailboxTabHref("evgenii.esaulko"), "/mail?box=evgenii.esaulko")
    assert.equal(mailList("sent"), "sent")
    assert.equal(mailList("inbox"), "inbox")
    assert.equal(mailList(undefined), "inbox")
    assert.equal(SENT_FOLDER, "Sent")
    assert.equal(mailboxTabHref("rechnungen", "sent"), "/mail?folder=sent")
    assert.equal(mailboxTabHref("info", "sent"), "/mail?box=info&folder=sent")
    assert.equal(mailboxTabHref("tarasbulba", "inbox"), "/mail?box=tarasbulba")
    assert.equal(mailboxAddress("bestellungen"), "bestellungen@broetli.com")
    assert.equal(mailboxTabHref("bestellungen", "sent"), "/mail?box=bestellungen&folder=sent")
    assert.equal(letterHref("info", "15", "sent"), "/mail?box=info&folder=sent&letter=15")
    assert.equal(composeHref("rechnungen", "sent"), "/mail?folder=sent&compose=1")
    const copy = sentRfc822("info@broetli.com", "a@b.c", "Счёт", "Добрый день", new Date("2026-12-17T16:00:00Z"))
    assert.match(copy, /^From: info@broetli\.com\r\nTo: a@b\.c\r\n/)
    assert.match(copy, /Subject: =\?UTF-8\?B\?/)
    assert.match(copy, /\r\n\r\nДобрый день\r\n$/)
    assert.equal(composeHref("rechnungen"), "/mail?compose=1")
    assert.equal(composeHref("info"), "/mail?box=info&compose=1")
  })

  it("accepts a letter from one of the mailboxes and rejects a bad one", () => {
    const ok = parseCompose({
      from: "evgenii.esaulko",
      to: " baker@example.com ",
      subject: " Счёт ",
      body: " Добрый день ",
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.draft.from, "evgenii.esaulko")
    assert.equal(ok.draft.to, "baker@example.com")
    assert.equal(ok.draft.subject, "Счёт")
    assert.equal(ok.draft.body, "Добрый день")
    assert.deepEqual(ok.draft.cc, [])
    assert.deepEqual(ok.draft.bcc, [])
    assert.equal(parseCompose({ from: "saulko", to: "a@b.c", subject: "s", body: "b" }).ok, false)
    assert.equal(parseCompose({ from: "info", to: "", subject: "s", body: "b" }).ok, false)
    assert.equal(parseCompose({ from: "info", to: "not-an-email", subject: "s", body: "b" }).ok, false)
    assert.equal(parseCompose({ from: "info", to: "a@b.c\nBcc: x", subject: "s", body: "b" }).ok, false)
    assert.equal(parseCompose({ from: "info", to: "a@b.c", subject: "hello\nBcc", body: "b" }).ok, false)
    assert.equal(parseCompose({ from: "info", to: "a@b.c", subject: "s", body: "  " }).ok, false)
  })

  it("splits comma-separated copy addresses and keeps an empty field empty", () => {
    const parsed = parseCompose({
      from: "info",
      to: "person@example.com",
      cc: " one@example.com, two@example.com, ",
      bcc: "hidden@example.com",
      subject: "Тема",
      body: "Текст",
    })
    assert.equal(parsed.ok, true)
    if (!parsed.ok) return
    assert.deepEqual(parsed.draft.cc, ["one@example.com", "two@example.com"])
    assert.deepEqual(parsed.draft.bcc, ["hidden@example.com"])
    assert.deepEqual(mailCopyFields(parsed.draft), {
      cc: ["one@example.com", "two@example.com"],
      bcc: ["hidden@example.com"],
    })
    assert.deepEqual(parseCopyList("  ", "cc"), { ok: true, addresses: [] })
    assert.deepEqual(mailCopyFields({}), {})
    const copy = sentRfc822(
      "info@broetli.com",
      "person@example.com",
      "Тема",
      "Текст",
      new Date("2026-12-18T03:00:00Z"),
      parsed.draft,
    )
    assert.match(copy, /To: person@example.com\r\nCc: one@example.com, two@example.com\r\nBcc: hidden@example.com\r\n/)
  })

  it("rejects a broken address in the copy fields and a header break", () => {
    const cc = parseCompose({
      from: "info",
      to: "a@b.c",
      cc: "ok@example.com, not-an-email",
      subject: "s",
      body: "b",
    })
    assert.equal(cc.ok, false)
    if (cc.ok) return
    assert.equal(cc.error, "Адрес копии не похож на почту.")
    const bcc = parseCompose({
      from: "info",
      to: "a@b.c",
      bcc: "hidden@example.com\nBcc: x",
      subject: "s",
      body: "b",
    })
    assert.equal(bcc.ok, false)
    if (bcc.ok) return
    assert.equal(bcc.error, "Адрес скрытой копии не похож на почту.")
  })

  it("sends through submission port 587 with that mailbox password", () => {
    const parsed = parseCompose({
      from: "info",
      to: "a@b.c",
      subject: "Тема",
      body: "Текст",
    })
    assert.equal(parsed.ok, true)
    if (!parsed.ok) return
    const missing = prepareSubmission(parsed.draft, {})
    assert.equal(missing.ok, false)
    const ready = prepareSubmission(parsed.draft, { MAIL_PASSWORD_INFO: "box-secret" })
    assert.equal(ready.ok, true)
    if (!ready.ok) return
    assert.equal(ready.settings.port, SUBMISSION_PORT)
    assert.equal(ready.settings.port, 587)
    assert.equal(ready.settings.secure, false)
    assert.equal(ready.settings.requireTLS, true)
    assert.equal(ready.settings.authUser, "info")
    assert.equal(ready.settings.authPass, "box-secret")
    assert.equal(ready.settings.from, "info@broetli.com")
    assert.equal(ready.settings.host, "vmd216914.contaboserver.net")
  })

  it("reads the unseen count from an IMAP status and hides a missing login", () => {
    assert.equal(parseImapUnseen("* STATUS INBOX (UNSEEN 4)\r\na2 OK\r\n"), 4)
    assert.equal(parseImapUnseen("a1 NO Authentication failed"), null)
    assert.equal(imapTaggedResult("a1 OK Logged in\r\n", "a1"), "OK")
    assert.equal(imapTaggedResult("a1 NO [AUTHENTICATIONFAILED]\r\n", "a1"), "NO")
    assert.equal(literalStep("", "c0"), "wait")
    assert.equal(literalStep("+ OK\r\n", "c0"), "send")
    assert.equal(literalStep("c0 NO [TRYCREATE] Mailbox doesn't exist: Sent\r\n", "c0"), "done")
    assert.equal(literalStep("+ OK\r\nc0 OK Append completed\r\n", "c0"), "done")
    const payload = Buffer.from("Hi\r\n")
    const wire = literalWire(payload)
    assert.equal(wire.length, payload.length + 2)
    assert.equal(wire.subarray(payload.length).toString("latin1"), "\r\n")
    const now = Date.parse("2026-12-17T14:30:00+01:00")
    const header = "From: Evgeniy Esaulko <esaulkoevgeniy@gmail.com>\r\nSubject: test\r\nDate: Thu, 17 Dec 2026 14:24:43 +0100\r\n\r\n"
    const seen = "From: TikTok <no-reply@notifications.tiktok.com>\r\nSubject: =?utf-8?Q?Live_report?=\r\nDate: Thu, 17 Dec 2026 14:19:07 +0100\r\n\r\n"
    const transcript = [
      `* 1 FETCH (UID 15 FLAGS (\\Recent) INTERNALDATE "17-Dec-2026 14:24:43 +0100" RFC822.SIZE 4654 BODY[HEADER.FIELDS (FROM SUBJECT DATE)] {${header.length}}`,
      header,
      ")",
      `* 2 FETCH (FLAGS (\\Seen) INTERNALDATE "17-Dec-2026 14:19:07 +0100" RFC822.SIZE 42515 BODY[HEADER.FIELDS (FROM SUBJECT DATE)] {${seen.length}}`,
      seen,
      ")",
      "a3 OK Fetch completed",
    ].join("\r\n")
    const files = parseImapFetch(transcript, now)
    assert.equal(files.length, 2)
    assert.equal(files[0]?.uid, "15")
    assert.equal(files[0]?.folder, "new")
    assert.equal(mailUid("15"), "15")
    assert.equal(mailUid("0"), null)
    assert.equal(replyAddress("Evgeniy Esaulko <esaulkoevgeniy@gmail.com>"), "esaulkoevgeniy@gmail.com")
    assert.equal(replySubject("test"), "Re: test")
    assert.equal(replySubject("Re: test"), "Re: test")
    assert.equal(replyBody("Hallo"), "\n\n> Hallo")
    assert.equal(forwardHref("info", "15"), "/mail?box=info&letter=15&compose=1&forward=1")
    assert.equal(forwardSubject("Sold"), "Fwd: Sold")
    assert.equal(forwardSubject("Fwd: Sold"), "Fwd: Sold")
    assert.equal(forwardSubject(""), "Fwd:")
    const forwarded = forwardBody(
      "Seller Notification <seller-notification@amazon.de>",
      "Thu, 17 Dec 2026 13:42:15 +0000",
      "Sold",
      "Order 123",
    )
    assert.match(forwarded, /^\n\n---------- Пересланное письмо ----------/)
    assert.match(forwarded, /От: Seller Notification <seller-notification@amazon.de>/)
    assert.match(forwarded, /Дата: Thu, 17 Dec 2026 13:42:15 \+0000/)
    assert.match(forwarded, /Тема: Sold/)
    assert.match(forwarded, /> Order 123/)
    assert.equal(forwardBody("", "", "", ""), "\n\n---------- Пересланное письмо ----------\nОт: —\nДата: —\nТема: без темы")
    assert.equal(PRINTEN_MAILBOX, "tarasbulba")
    assert.equal(MAILBOX_USERS.includes(PRINTEN_MAILBOX), true)
    assert.equal(printenMailHref(), "/printen/mail")
    assert.equal(printenMailHref("15"), "/printen/mail?letter=15")
    assert.equal(printenMailHref("0"), "/printen/mail")
    assert.equal(printenMailHref("abc"), "/printen/mail")
    assert.equal(printenMailQuery("sent"), "/printen/mail?folder=sent")
    assert.equal(printenComposeHref("inbox"), "/printen/mail?compose=1")
    assert.equal(printenComposeHref("sent"), "/printen/mail?folder=sent&compose=1")
    assert.equal(printenReplyHref("15", "inbox"), "/printen/mail?letter=15&compose=1")
    assert.equal(printenForwardHref("15", "sent"), "/printen/mail?folder=sent&letter=15&compose=1&forward=1")
    assert.equal(safeMailBack("/printen/mail"), "/printen/mail")
    assert.equal(safeMailBack("/printen/mail?folder=sent"), "/printen/mail?folder=sent")
    assert.equal(safeMailBack("/mail"), null)
    assert.equal(safeMailBack("https://example.com"), null)
    assert.equal(mailboxActionAllowed("tarasbulba", { office: false, printen: true }), true)
    assert.equal(mailboxActionAllowed("info", { office: false, printen: true }), false)
    assert.equal(mailboxActionAllowed("info", { office: true, printen: false }), true)
    assert.equal(mailboxActionAllowed("tarasbulba", { office: false, printen: false }), false)
    const fromTaras = "From: Taras <tarasbulba@broetli.com>\r\nTo: info@broetli.com\r\nSubject: Hello\r\nDate: Thu, 17 Dec 2026 18:00:00 +0100\r\n\r\nText\r\n"
    const fromAmazon = "From: Amazon <seller-notification@amazon.de>\r\nTo: tarasbulba@broetli.com\r\nSubject: Sold\r\nDate: Thu, 17 Dec 2026 13:42:15 +0000\r\n\r\nOrder\r\n"
    assert.equal(sentByMailbox(fromTaras, "tarasbulba"), true)
    assert.equal(sentByMailbox(fromAmazon, "tarasbulba"), false)
    assert.equal(sentByMailbox(fromTaras, "info"), false)
    assert.deepEqual(sentCopiesToKeep([], [fromTaras, fromAmazon], "tarasbulba"), [fromTaras])
    assert.deepEqual(sentCopiesToKeep([fromTaras], [fromTaras, fromAmazon], "tarasbulba"), [])
    assert.deepEqual(sentCopiesToKeep([], [fromTaras, fromTaras], "tarasbulba"), [fromTaras])
    assert.equal(
      letterText("Content-Type: text/plain; charset=utf-8\n\nHallo Herr Esaulko"),
      "Hallo Herr Esaulko",
    )
    assert.equal(
      letterText(
        "Content-Type: text/html; charset=utf-8\nContent-Transfer-Encoding: quoted-printable\n\n<p>Hallo</p>",
      ),
      "Hallo",
    )
    assert.equal(
      letterText(
        [
          'Content-Type: multipart/related; boundary="outer"',
          "",
          "--outer",
          'Content-Type: multipart/alternative; boundary="inner"',
          "",
          "--inner",
          "Content-Type: text/plain; charset=utf-8",
          "",
          "danke",
          "--inner",
          "Content-Type: text/html; charset=utf-8",
          "",
          "<p>danke</p>",
          "--inner--",
          "--outer",
          "Content-Type: image/png",
          "Content-Transfer-Encoding: base64",
          "",
          "aaaa",
          "--outer--",
          "",
        ].join("\n"),
      ),
      "danke",
    )
    assert.equal(
      letterText(
        [
          'Content-Type: multipart/related; boundary="outer"',
          "",
          "--outer",
          'Content-Type: multipart/alternative; boundary="inner"',
          "",
          "--inner",
          "Content-Type: text/html; charset=utf-8",
          "",
          "<p>danke</p>",
          "--inner--",
          "--outer--",
          "",
        ].join("\n"),
      ),
      "danke",
    )
    assert.equal(files[0]?.subject, "test")
    assert.equal(files[0]?.from, "Evgeniy Esaulko <esaulkoevgeniy@gmail.com>")
    assert.equal(files[0]?.bytes, 4654)
    assert.equal(files[0]?.ageMinutes, 5)
    assert.equal(files[1]?.folder, "cur")
    assert.equal(files[1]?.subject, "Live report")
    assert.equal(parseImapFetch("a3 OK Fetch completed\r\n").length, 0)
    const older = "From: A <a@b.c>\nSubject: Older\nDate: Thu, 17 Dec 2026 13:00:00 +0100\n\nFirst\n"
    const newer = "From: B <b@c.d>\nTo: c@d.e\nSubject: Newer\nDate: Thu, 17 Dec 2026 18:00:00 +0100\n\nSecond\n"
    const listed = parseListedLetters(
      [
        `* 1 FETCH (UID 2 BODY[] {${older.length}}`,
        older,
        ")",
        `* 2 FETCH (UID 9 BODY[] {${newer.length}}`,
        newer,
        ")",
        "d2 OK Fetch completed",
      ].join("\n"),
    )
    assert.deepEqual(
      listed.map((item) => item.subject),
      ["Newer", "Older"],
    )
    assert.equal(listed[0]?.uid, "9")
    assert.equal(listed[0]?.body, "Second")
    assert.equal(listed[0]?.to, "c@d.e")
    const line = "X".repeat(40)
    const fat = `From: A <a@b.c>\r\nSubject: Fat\r\nDate: Thu, 17 Dec 2026 12:00:00 +0100\r\n\r\n${Array.from({ length: 30 }, () => line).join("\r\n")}\r\n`
    const thin = "From: B <b@c.d>\r\nSubject: Thin\r\nDate: Thu, 17 Dec 2026 12:05:00 +0100\r\n\r\nHi\r\n"
    const last = "From: C <c@d.e>\r\nSubject: Last\r\nDate: Thu, 17 Dec 2026 12:10:00 +0100\r\n\r\nEnd\r\n"
    const frame = (seq: number, uid: number, body: string) =>
      `* ${seq} FETCH (UID ${uid} BODY[] {${body.length}}\r\n${body}\r\n)\r\n`
    const kept = parseListedLetters(
      `${frame(1, 1, fat)}${frame(2, 2, thin)}${frame(3, 3, last)}d2 OK Fetch completed\r\n`,
    )
    assert.deepEqual(
      kept.map((item) => item.subject),
      ["Last", "Thin", "Fat"],
    )
    assert.equal(kept[1]?.body, "Hi")
    const attached = "From: A <a@b.c>\r\nSubject: Photo\r\nDate: Thu, 17 Dec 2026 18:00:00 +0100\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nSee the file\r\n--b\r\nContent-Type: application/pdf\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=scan.pdf\r\n\r\n{999}\r\n FETCH (\r\nd2 OK\r\nJVBERi0\r\n--b--\r\n"
    const after = "From: B <b@c.d>\r\nSubject: After\r\nDate: Thu, 17 Dec 2026 18:05:00 +0100\r\n\r\nNext\r\n"
    const withFile = parseListedLetters(
      `* 1 FETCH (UID 8 FLAGS (\\Seen) BODY[] {${attached.length}}\r\n${attached})\r\n* 2 FETCH (UID 9 FLAGS (\\Recent) BODY[] {${after.length}}\r\n${after})\r\nd2 OK Fetch completed\r\n`,
    )
    assert.deepEqual(
      withFile.map((item) => item.subject),
      ["After", "Photo"],
    )
    assert.equal(withFile.find((item) => item.uid === "8")?.body.includes("See the file"), true)
    const partial = `* 1 FETCH (UID 8 BODY[] {${attached.length}}\r\n${attached}`
    assert.equal(imapFetchDone(partial, "d2"), false)
    assert.equal(imapFetchDone(`${partial})\r\nd2 OK Fetch completed\r\n`, "d2"), true)
    assert.equal(letterText("Content-Type: text/plain\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nHi=ZZ\r\n"), "Hi")
    assert.equal(
      letterText(
        "Content-Type: text/plain; charset=utf-8\n\n<b><i>Julia Herberg</i></b> hat die folgende Bewertung\nmit 5 Sternen fuer das Produkt <b>Lieferung</b> abgegeben\n\n<b>Super netter Kontakt und leckere Ware</b>\n<i>Super netter Kontakt und sehr bemueht</i>\n",
      ),
      "Julia Herberg hat die folgende Bewertung\nmit 5 Sternen fuer das Produkt Lieferung abgegeben\n\nSuper netter Kontakt und leckere Ware\nSuper netter Kontakt und sehr bemueht",
    )
    assert.equal(
      readableLetter("<p>Zeile eins<br>Zeile zwei</p><p>Brot &amp; K&auml;se</p>", true),
      "Zeile eins\nZeile zwei\nBrot & Käse",
    )
    assert.equal(readableLetter("Hallo Herr Esaulko"), "Hallo Herr Esaulko")
    assert.equal(letterWhen("Thu, 17 Dec 2026 17:00:00 +0100"), "17.12.26, 17:00")
    assert.equal(letterWhen("Thu, 17 Dec 2026 13:42:15 +0000"), "17.12.26, 14:42")
    assert.equal(letterWhen(""), "—")
    const unseen = "From: A <a@b.c>\nSubject: New\nDate: Thu, 17 Dec 2026 12:00:00 +0100\n\nHi\n"
    const seenBody = "From: B <b@c.d>\nSubject: Old\nDate: Thu, 17 Dec 2026 11:00:00 +0100\n\nBye\n"
    const flagged = parseListedLetters(
      [
        `* 1 FETCH (UID 1 FLAGS (\\Recent) BODY[] {${unseen.length}}`,
        unseen,
        ")",
        `* 2 FETCH (UID 2 FLAGS (\\Seen) BODY[] {${seenBody.length}}`,
        seenBody,
        ")",
        "d2 OK Fetch completed",
      ].join("\n"),
    )
    assert.equal(flagged.find((item) => item.uid === "1")?.unread, true)
    assert.equal(flagged.find((item) => item.uid === "1")?.starred, false)
    assert.equal(flagged.find((item) => item.uid === "2")?.unread, false)
    assert.equal(flagged.find((item) => item.uid === "2")?.starred, false)
    const important = "From: A <a@b.c>\nSubject: Keep\nDate: Thu, 17 Dec 2026 13:00:00 +0100\n\nYes\n"
    const marked = parseListedLetters(
      [
        `* 1 FETCH (UID 4 FLAGS (\\Flagged) BODY[] {${important.length}}`,
        important,
        ")",
        `* 2 FETCH (UID 5 FLAGS (\\Seen \\Flagged) BODY[] {${seenBody.length}}`,
        seenBody,
        ")",
      ].join("\n"),
    )
    assert.equal(letterFlagged("FLAGS (\\Flagged)"), true)
    assert.equal(letterFlagged("FLAGS (\\Seen)"), false)
    assert.equal(marked.find((item) => item.uid === "4")?.starred, true)
    assert.equal(marked.find((item) => item.uid === "4")?.unread, true)
    assert.equal(marked.find((item) => item.uid === "5")?.starred, true)
    assert.equal(marked.find((item) => item.uid === "5")?.unread, false)
    assert.equal(starStoreCommand("4", true), "UID STORE 4 +FLAGS (\\Flagged)")
    assert.equal(starStoreCommand("4", false), "UID STORE 4 -FLAGS (\\Flagged)")
    assert.equal(imapQuote('a"b'), '"a\\"b"')
    assert.equal(unreadBadge(3), "3")
    assert.equal(unreadBadge(null), "—")
    assert.equal(MAIL_REFRESH_MS, 30_000)
    assert.equal(SPAM_FOLDER, "Junk")
    assert.equal(TRASH_FOLDER, "Trash")
    assert.notEqual(SPAM_FOLDER, TRASH_FOLDER)
    assert.equal(mailboxPassword("rechnungen", { MAIL_READ_PASSWORD: " secret " }), "secret")
    assert.equal(mailboxPassword("info", { MAIL_PASSWORD_INFO: "box" }), "box")
    assert.equal(mailboxPassword("info", {}), "")
    assert.equal(
      mailboxPassword("evgenii.esaulko", { MAIL_PASSWORD_EVGENII_ESAULKO: "box" }),
      "box",
    )
    assert.equal(mailboxPassword("bestellungen", { MAIL_PASSWORD_BESTELLUNGEN: "box" }), "box")
  })

  it("names the selected mailbox on the view", () => {
    const view = buildMailView({
      checkedAt: "2026-12-17T13:00:00+01:00",
      sshOk: true,
      sshError: "",
      mx: ["10 mail.example"],
      addresses: ["95.111.236.145"],
      snapshot: { folders: { new: true, cur: true, tmp: true }, files: [] },
      mailbox: "info@broetli.com",
      maildir: "/home/info/Maildir",
    })
    assert.equal(view.mailbox, "info@broetli.com")
    assert.equal(view.maildir, "/home/info/Maildir")
    assert.equal(view.mxHere, true)
  })

  it("does not call the mailbox a success when the password was not given", () => {
    const view = buildMailView({
      checkedAt: "2026-12-17T12:30:00+01:00",
      sshOk: false,
      sshError: "пароль ящика не передан странице",
      mx: [],
      addresses: [],
      snapshot: null,
    })
    assert.equal(view.sshOk, false)
    assert.equal(view.rows.length, 0)
    assert.match(view.banner.text, /пароль ящика не передан странице/)
    assert.equal(view.folders.new, false)
  })
})
