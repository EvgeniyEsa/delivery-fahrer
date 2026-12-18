export function OrderWhatsApp({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-11 items-center justify-center self-start rounded-lg bg-[#128C7E] px-4 text-base font-semibold text-white"
    >
      WhatsApp
    </a>
  )
}
