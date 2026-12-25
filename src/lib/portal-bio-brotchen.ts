export function isBioBrotchen(name: string) {
  return /bio\s*brötchen/i.test(name.trim())
}
