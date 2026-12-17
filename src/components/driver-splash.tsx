export const driverSplashColor = "#3c3f46"

export function DriverSplash() {
  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center"
      style={{ backgroundColor: driverSplashColor }}
      aria-hidden="true"
    >
      <style>{`html,body{background:${driverSplashColor}}`}</style>
      <img
        src="/driver/mark-512.png"
        alt=""
        width={176}
        height={176}
        decoding="sync"
      />
    </div>
  )
}
