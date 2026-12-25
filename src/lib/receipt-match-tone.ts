export function receiptMatchTextTone(status?: string) {
  return status === "matched" ? "text-green-700" : "text-muted-foreground"
}
