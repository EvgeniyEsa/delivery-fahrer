import { connection } from "next/server"

import { loadSharedKanban } from "@/lib/kanban-file"
import { hasOfficeSession } from "@/lib/office-session"

export async function GET() {
  await connection()
  if (!(await hasOfficeSession())) {
    return Response.json({ error: "unauthorized" }, { status: 401 })
  }
  const board = await loadSharedKanban()
  return Response.json(board, {
    headers: { "cache-control": "no-store" },
  })
}
