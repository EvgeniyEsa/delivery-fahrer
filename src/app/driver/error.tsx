"use client"

export default function DriverError({
  retry,
}: {
  error: unknown
  retry: () => void
}) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Маршрут не открылся</h1>
      <p className="text-base leading-snug">Нажми кнопку, маршрут откроется снова.</p>
      <button
        type="button"
        onClick={() => {
          retry()
          window.location.assign("/driver")
        }}
        className="h-12 rounded-lg bg-foreground text-sm font-medium text-background"
      >
        Открыть маршрут
      </button>
    </main>
  )
}
