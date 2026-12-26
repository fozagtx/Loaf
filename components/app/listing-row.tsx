import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { LoafPicture } from "@/components/art/pictures";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { monthsLeft, monthsWords } from "@/lib/loan";
import type { Listing } from "@/lib/market/listings";
import { dollars, money, percent, sharePercent } from "@/lib/money";

/** One loan in the marketplace. The whole row opens it. */
export function ListingRow({ listing, matched }: { listing: Listing; matched?: boolean }) {
  const { loan } = listing;
  const months = monthsLeft(loan);
  const share = sharePercent(listing.units, loan.units);
  const size = `${money(dollars(loan.units))} loan`;
  return (
    <Link
      href={`/loans/${loan.id}?listing=${listing.id}`}
      className="grid min-h-14 w-full grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 rounded-base border border-border bg-card px-4 py-4 text-left hover:bg-tile focus-visible:ring-2 focus-visible:ring-black focus-visible:outline-hidden sm:grid-cols-[52px_minmax(0,1.6fr)_minmax(0,0.8fr)_80px_minmax(0,0.9fr)_20px] sm:gap-4 sm:px-5"
    >
      <LoafPicture className="w-full" />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 text-[17px] font-medium">
          {loan.type}
          {matched && <Badge className="border-transparent bg-main">Matches you</Badge>}
        </span>
        <span className="block text-sm text-muted sm:hidden">
          {size}, {monthsWords(months)}
        </span>
        <span className="block text-sm text-muted max-sm:hidden">
          {size}, {percent(loan.rate)} a year
        </span>
      </span>
      <span className="max-sm:hidden">
        <span className="block font-medium tabular-nums">{months}</span>
        <span className="block text-sm text-muted">{months === 1 ? "month left" : "months left"}</span>
      </span>
      <span className="max-sm:hidden">
        <StatusBadge status={loan.status} />
      </span>
      <span className="text-right sm:text-left">
        <span className="block font-display text-xl font-semibold tabular-nums">{money(listing.price)}</span>
        <span className="block text-sm text-muted">
          <span className="max-sm:hidden">for </span>
          {share}
        </span>
      </span>
      <ArrowRight aria-hidden="true" className="size-5 max-sm:hidden" />
    </Link>
  );
}
