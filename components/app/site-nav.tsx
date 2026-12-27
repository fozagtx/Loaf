import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { Logo } from "@/components/art/logo";
import { buttonVariants } from "@/components/ui/button";
import { offersOf } from "@/lib/market/offers";
import { context, viewer } from "@/lib/session";
import { hasTestMoney } from "@/lib/stellar/test-money";
import { turnOf } from "@/lib/turn";

import { Account, type NavLink } from "./account";
import { LogInButton } from "./log-in";

const LINK = "flex min-h-11 items-center gap-1.5 text-[15px] whitespace-nowrap text-muted hover:text-ink";

/** The header on every app page. */
export function SiteNav() {
  return (
    <header className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-3 px-3 py-4 sm:px-6">
      <Link href="/" aria-label="Loaf home" className="flex min-h-11 items-center">
        <Logo className="h-8 w-auto sm:h-9" />
      </Link>
      <Suspense fallback={<span className="min-h-11" />}>
        <Who />
      </Suspense>
    </header>
  );
}

async function Who() {
  const [me, asks] = await Promise.all([viewer(), context()]).catch((error) => {
    unstable_rethrow(error);
    console.error("The header couldn't load.", (error as Error).message);
    return [null, null] as const;
  });
  if (!me || !asks) {
    return (
      <div className="flex items-center gap-2 sm:gap-6">
        <Link href="/#how" className={`${LINK} max-sm:hidden`}>
          How it works
        </Link>
        <div className="flex items-center gap-2">
          <LogInButton className="max-sm:px-3 max-sm:text-sm">
            Connect wallet
          </LogInButton>
          <Link href="/sell" className={buttonVariants({ variant: "neutral", className: "max-[389px]:hidden max-sm:px-3 max-sm:text-sm" })}>
            Sell a loan
          </Link>
        </div>
      </div>
    );
  }

  const offers = await offersOf(asks);
  const mine = offers.filter((offer) => turnOf(offer) === (offer.buyer === me.wallet ? "buyer" : "seller")).length;
  const links: NavLink[] = [
    ...(me.desks.includes("admin") ? [{ href: "/admin", label: "Admin desk" }] : []),
    ...(me.desks.includes("trustee") ? [{ href: "/trustee", label: "Trustee desk" }] : []),
    ...(me.desks.includes("paymentCompany") ? [{ href: "/payments", label: "Payment desk" }] : []),
    { href: "/market", label: "Loans" },
    ...(me.member?.status === "approved"
      ? [
          { href: "/offers", label: "Offers", count: mine },
          { href: "/mine", label: "My loans" },
          { href: "/sell", label: "Sell a loan" },
        ]
      : me.desks.length
        ? []
        : [{ href: "/join", label: "Join Loaf" }]),
  ];
  return (
    <div className="flex items-center gap-2 lg:gap-6">
      <nav aria-label="Pages" className="hidden items-center gap-5 md:flex lg:gap-6">
        {links
          .filter(({ href }) => href !== "/sell")
          .map(({ href, label, count }) => (
            <Link key={href} href={href} className={LINK}>
              {label}
              {count ? <span className="flex size-5 items-center justify-center rounded-full bg-main text-xs font-medium text-ink">{count}</span> : null}
            </Link>
          ))}
      </nav>
      <Account wallet={me.wallet} name={me.member?.name ?? null} links={links} testMoney={hasTestMoney()} />
    </div>
  );
}
