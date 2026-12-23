export function portalAccessCopy(input: {
  href: string
  login: string
  password: string
  guide: string
}) {
  return [
    input.href ? `Link\n${input.href}` : "",
    input.login ? `Anmeldung\n${input.login}` : "",
    input.password ? `Passwort\n${input.password}` : "",
    input.guide.trim(),
  ]
    .filter(Boolean)
    .join("\n\n")
}
