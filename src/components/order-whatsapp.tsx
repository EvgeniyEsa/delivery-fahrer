export function OrderWhatsApp({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-12 w-full items-center justify-center rounded-lg bg-[#128C7E] px-4 text-base font-semibold text-white sm:w-auto sm:self-start md:hidden"
    >
      WhatsApp
    </a>
  )
}
