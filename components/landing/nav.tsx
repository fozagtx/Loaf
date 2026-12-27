import Link from "next/link"
import { unstable_rethrow } from "next/navigation"
import { Suspense } from "react"

import { LogInButton } from "@/components/app/log-in"
import { Logo } from "@/components/art/logo"
import { buttonVariants } from "@/components/ui/button"
import { currentWallet } from "@/lib/session"

export function Nav() {
  return (
    <header className="mx-auto flex w-full max-w-[1360px] items-center justify-between gap-3 px-4 py-4 sm:px-6">
      <Link href="/" aria-label="Loaf home" className="flex min-h-11 items-center">
        <Logo className="h-8 w-auto sm:h-10" />
      </Link>
      <div className="flex items-center gap-3 sm:gap-6">
        <nav aria-label="Sections" className="max-sm:hidden">
          <Link href="#how" className="flex min-h-11 items-center text-sm whitespace-nowrap text-muted hover:text-ink sm:text-[15px]">
            How it works
          </Link>
        </nav>
        <Suspense fallback={<span className="min-h-11" />}>
          <Wallet />
        </Suspense>
      </div>
    </header>
  )
}

/** People who are already connected go straight to the app. */
async function Wallet() {
  const wallet = await currentWallet().catch((error) => {
    unstable_rethrow(error)
    return null
  })
  if (!wallet) return <LogInButton goTo="/market">Connect wallet</LogInButton>
  return (
    <Link href="/market" className={buttonVariants()}>
      Open Loaf
    </Link>
  )
}
