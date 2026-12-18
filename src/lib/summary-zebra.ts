/** Class for summary tables whose date rows alternate white and gray. */
export const SUMMARY_ZEBRA = "summary-zebra"

/** Even rows are gray, odd rows are white. Index is zero-based. */
export function summaryRowTone(index: number) {
  return index % 2 === 0 ? "white" : "gray"
}
