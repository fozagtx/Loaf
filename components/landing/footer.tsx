import { Logo } from "@/components/art/logo"

export function Footer({ className = "max-w-[1312px]" }: { className?: string }) {
  return (
    <footer className={`mx-auto mt-auto flex w-full flex-wrap items-center justify-between gap-4 border-t border-border px-4 py-8 text-sm text-muted sm:px-6 ${className}`}>
      <Logo className="h-8 w-auto" />
      <p>Loaf runs on Stellar’s test network. No real money moves.</p>
    </footer>
  )
}
