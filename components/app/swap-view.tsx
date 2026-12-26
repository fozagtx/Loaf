"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AppPage, type Says } from "@/components/app/crumb-card";
import { PriceSummary, type SummaryRow } from "@/components/app/price-summary";
import { SignButton } from "@/components/app/sign-sheet";
import { Cheer } from "@/components/fx/cheer";
import { buttonVariants } from "@/components/ui/button";
import { PageTitle, Panel } from "@/components/ui/panel";
import { showTime, stillOwed } from "@/lib/loan";
import type { Agreement, Offer } from "@/lib/market/offers";
import { count, dollars, feeOf, money, sharePercent, shareOf } from "@/lib/money";
import { playSound, readySound } from "@/lib/sound";
import { turnOf } from "@/lib/turn";
import { cn } from "@/lib/utils";

const EACH = { month: "You collect each month", fortnight: "You collect every two weeks", week: "You collect each week" };

export function SwapView({ wallet, offer, agreement }: { wallet: string; offer: Offer; agreement: Agreement }) {
  const router = useRouter();
  const [justSold, setJustSold] = useState(false);
  const { listing, units, price, status } = offer;
  const { loan } = listing;
  const side = offer.buyer === wallet ? "buyer" : "seller";
  const turn = turnOf(offer);
  const [mine, done] = [turn === side, status === "done"];
  const share = sharePercent(units, loan.units);

  // The other side signs on their own device, so look again now and then.
  useEffect(() => {
    if (done || !turn || mine) return;
    const timer = setInterval(() => document.visibilityState === "visible" && router.refresh(), 15_000);
    return () => clearInterval(timer);
  }, [done, turn, mine, router]);

  const rows: SummaryRow[] =
    side === "buyer"
      ? [
          { label: "You pay", value: money(price) },
          { label: "Your share of the loan", value: share },
          { label: EACH[loan.every], value: `Up to ${money(shareOf(loan.repayment, units, loan.units))}` },
          { label: "Total if every repayment arrives", value: money(shareOf(stillOwed(loan), units, loan.units)) },
        ]
      : [
          { label: "You sell", value: `${count(units)} units, ${share}` },
          { label: "Price", value: money(price) },
          { label: "Our 1% fee", value: money(feeOf(price)) },
          { label: "You get today", value: money(price - feeOf(price)) },
        ];

  const says: Says = done
    ? { mood: "happy", text: side === "buyer" ? `Done. You own ${share} of this loan.` : `Done. ${money(price - feeOf(price))} is in your wallet.` }
    : !turn
      ? { mood: "think", text: "This offer has ended, so nothing will move." }
      : mine
        ? { mood: "wait", text: side === "seller" ? "Read the agreement, then sign. Nothing moves until the buyer signs too." : "The seller has signed. When you sign, the units and the money swap at the same moment." }
        : { mood: "wait", text: side === "seller" ? "You’ve signed. Now it’s the buyer’s turn." : "The seller signs first. I’ll show it here when they do." };

  return (
    <AppPage
      says={says}
      first={
        <Panel>
          {justSold && <Cheer />}
          <PageTitle>{done ? "The swap is done." : "Sign and swap"}</PageTitle>
          <p className="mt-3 text-[17px] text-muted">
            {loan.type} loan, {money(dollars(loan.units))}. {side === "buyer" ? `Seller: ${offer.sellerName}.` : `Buyer: ${offer.buyerName}.`}
          </p>
          <PriceSummary rows={rows} className="mt-5" />
          <ol className="mt-5 grid gap-2 sm:grid-cols-2">
            <Signed name={`Seller, ${offer.sellerName}`} at={offer.sellerSigned || done ? agreement.sellerSignedAt : null} />
            <Signed name={`Buyer, ${offer.buyerName}`} at={agreement.buyerSignedAt} />
          </ol>
        </Panel>
      }
    >
      <Panel title="The agreement">
        <div tabIndex={0} role="region" aria-label="Agreement text" className="max-h-96 overflow-y-auto rounded-base bg-tile p-4 text-[15px] leading-relaxed wrap-anywhere whitespace-pre-line focus-visible:ring-2 focus-visible:ring-black focus-visible:outline-hidden sm:p-5">
          {agreement.text}
        </div>
        <p className="mt-3 text-sm wrap-anywhere text-muted">Fingerprint: {agreement.fingerprint}. If one letter changes, this changes too.</p>
        <div className="mt-5 grid gap-3">
          {mine && (
            <div onPointerDown={readySound}>
              <SignButton
                wallet={wallet}
                jobs={[side === "seller" ? { do: "sell", offer: offer.id } : { do: "buy", offer: offer.id }]}
                size="lg"
                className="w-full"
                title={side === "seller" ? "Sign the sale" : `Buy ${share} of this loan`}
                body={
                  side === "seller"
                    ? `You agree to give ${count(units)} units and get ${money(price - feeOf(price))}. The buyer then has 24 hours to sign.`
                    : `You give ${money(price)} and get ${count(units)} units. If anything fails, you keep your money.`
                }
                rows={rows}
                risk={side === "buyer"}
                onDone={() => {
                  if (side === "seller") return;
                  setJustSold(true);
                  // The button is far down on a phone, and the good news is at the top.
                  window.scrollTo({ top: 0 });
                  playSound("right");
                }}
              >
                {side === "seller" ? "Sign the sale" : `Buy for ${money(price)}`}
              </SignButton>
            </div>
          )}
          <a href={`/api/agreements/${offer.id}`} download className={cn(buttonVariants({ variant: "neutral" }), "w-full")}>
            {done ? "Download the signed copy" : "Download the agreement"}
          </a>
          {done && (
            <Link href="/mine" className={buttonVariants({ size: "lg", className: "w-full" })}>
              See my loans
            </Link>
          )}
          {agreement.tx && (
            <a href={`https://stellar.expert/explorer/testnet/tx/${agreement.tx}`} target="_blank" rel="noreferrer" className="mx-auto flex min-h-11 items-center text-[15px] underline underline-offset-4">
              See the swap on Stellar
            </a>
          )}
        </div>
      </Panel>
    </AppPage>
  );
}

function Signed({ name, at }: { name: string; at: Date | null }) {
  return (
    <li className="flex items-center gap-3 rounded-base bg-tile px-4 py-3">
      <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border-2", at ? "border-ink bg-main" : "border-outline")}>
        {at && <Check className="size-4" strokeWidth={3} />}
      </span>
      <span className="min-w-0">
        <span className="block font-medium wrap-anywhere">{name}</span>
        <span className="block text-sm text-muted">{at ? `Signed ${showTime(at)}` : "Not signed yet"}</span>
      </span>
    </li>
  );
}
