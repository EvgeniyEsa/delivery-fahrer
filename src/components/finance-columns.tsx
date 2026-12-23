"use client"

import { createContext, useContext, useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  financeColumnShown,
  financeColumnsClass,
  nextFinanceOpen,
  type FinanceColumnId,
} from "@/lib/finance-expand"

const FinanceExpandContext = createContext<{
  open: FinanceColumnId | null
  toggle: (column: FinanceColumnId) => void
} | null>(null)

export function FinanceColumns({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<FinanceColumnId | null>(null)
  return (
    <FinanceExpandContext.Provider
      value={{
        open,
        toggle: (column) => setOpen((current) => nextFinanceOpen(current, column)),
      }}
    >
      <div data-finance-columns="" data-finance-open={open ?? ""} className={financeColumnsClass(open)}>
        {children}
      </div>
    </FinanceExpandContext.Provider>
  )
}

export function FinanceColumn({
  column,
  className,
  children,
}: {
  column: FinanceColumnId
  className: string
  children: ReactNode
}) {
  const expand = useContext(FinanceExpandContext)
  if (expand && !financeColumnShown(expand.open, column)) return null
  return (
    <section data-finance-column={column} className={className}>
      {children}
    </section>
  )
}

export function FinanceColumnHead({ column, title }: { column: FinanceColumnId; title: string }) {
  const expand = useContext(FinanceExpandContext)
  const opened = expand?.open === column
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <Button
        type="button"
        variant="outline"
        data-finance-expand={column}
        onClick={() => expand?.toggle(column)}
      >
        {opened ? "Свернуть" : "Раскрыть"}
      </Button>
    </div>
  )
}
