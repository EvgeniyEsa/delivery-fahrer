type BakeryMailLine = { name: string; quantity: number }

const TABLE =
  'width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;max-width:520px;margin:8px 0 16px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.4;color:#18181b"'
const HEAD_CELL =
  "padding:10px 12px;border:1px solid #d4d4d8;background:#e4e4e7;font-weight:700;vertical-align:middle"
const BODY_CELL = "padding:10px 12px;border:1px solid #d4d4d8;vertical-align:middle"

export function bakeryOrderTableHtml(lines: BakeryMailLine[]) {
  const rows = lines
    .map((line, index) => {
      const fill = index % 2 === 0 ? "#ffffff" : "#f4f4f5"
      return `<tr>
<td align="left" style="${BODY_CELL};background:${fill};text-align:left">${escapeHtml(line.name)}</td>
<td align="right" style="${BODY_CELL};background:${fill};text-align:right;width:88px;white-space:nowrap">${line.quantity}</td>
</tr>`
    })
    .join("\n")
  return `<table ${TABLE}>
<thead>
<tr>
<th align="left" style="${HEAD_CELL};text-align:left">Produkt</th>
<th align="right" style="${HEAD_CELL};text-align:right;width:88px">Menge</th>
</tr>
</thead>
<tbody>
${rows}
</tbody>
</table>`
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}
