"use client"

export function DriverStatsFilter({
  month,
  day,
  months,
}: {
  month: string
  day: string
  months: { value: string; name: string }[]
}) {
  return (
    <form
      method="get"
      className="flex flex-wrap items-end gap-3"
      onChange={(event) => event.currentTarget.requestSubmit()}
    >
      <label className="flex flex-col gap-1 text-sm">
        Месяц
        <select name="month" defaultValue={month} className="h-10 rounded-lg border bg-background px-3">
          <option value="">Все месяцы</option>
          {months.map((item) => (
            <option key={item.value} value={item.value}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Число
        <select name="day" defaultValue={day} className="h-10 rounded-lg border bg-background px-3">
          <option value="">Все числа</option>
          {Array.from({ length: 31 }, (_, index) => String(index + 1)).map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
    </form>
  )
}
