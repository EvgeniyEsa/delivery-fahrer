export function mailAppKeepsMailboxes(standalone: boolean, manifestHref: string) {
  return standalone && manifestHref.includes("mail.webmanifest")
}
