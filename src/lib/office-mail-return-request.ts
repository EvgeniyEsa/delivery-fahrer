import { headers } from "next/headers"

import {
  OFFICE_PATH_HEADER,
  officeMailReturn,
  officePathFromReferer,
} from "@/lib/office-mail-return"

export async function officeReturnFromRequest(): Promise<"/mail" | null> {
  const headerStore = await headers()
  const path =
    headerStore.get(OFFICE_PATH_HEADER) ||
    headerStore.get("next-url") ||
    officePathFromReferer(headerStore.get("referer"))
  return officeMailReturn(path)
}
