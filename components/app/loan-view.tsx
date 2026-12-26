"use client";

import Link from "next/link";
import { useState } from "react";

import { makeOffer } from "@/app/actions";
import { AppPage, type Says } from "@/components/app/crumb-card";
import { ListingRow } from "@/components/app/listing-row";
import { LoanBar } from "@/components/app/loan-bar";
import { LogInButton } from "@/components/app/log-in";
import { PriceSummary, RiskLine } from "@/components/app/price-summary";
import { useAction } from "@/components/app/use-action";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { NumberField } from "@/components/ui/field";
import { PageTitle, Panel, Problem } from "@/components/ui/panel";
import { StatTiles } from "@/components/ui/stat-tile";
import { daysLate, EVERY, monthsLeft, nextDue, showDay, SMALLEST_SALE, stillOwed } from "@/lib/loan";
import type { Listing } from "@/lib/market/listings";
import type { Loan } from "@/lib/market/loans";
import type { Repayment } from "@/lib/market/repayments";
import { count, dollars, money, percent, priceOf, readCount, readMoney, sharePercent, shareOf } from "@/lib/money";

const EACH_LABEL = { month: "You collect each month", fortnight: "You collect every two weeks", week: "You collect each week" };
const EACH_WORDS = { month: "a month", fortnight: "every two weeks", week: "a week" };
const REPAID_LABEL = { month: "Repaid each month", fortnight: "Repaid every two weeks", week: "Repaid each week" };

type Props = {
  loan: Loan;
  listing: Listing | null;
  /** Everything the seller owns, listed or not. */
  sellerUnits: number;
  others: Listing[];
  repayments: Pick<Repayment, "amount" | "tx" | "at">[];
  viewer: { wallet: string; approved: boolean; units: number } | null;
};

export function LoanView({ loan, listing, sellerUnits, others, repayments, viewer }: Props) {
  const [text, setText] = useState(listing ? count(listing.units) : "");
  const [ownPrice, setOwnPrice] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const { busy, problem, run, setProblem } = useAction();

  const own = Boolean(viewer && listing?.seller === viewer.wallet);
  const typed = readCount(text);
  const units = listing && typed && typed >= SMALLEST_SALE && typed <= listing.units ? typed : null;
  const unitsProblem = !listing || units ? null : typed && typed > listing.units ? `Only ${count(listing.units)} units are for sale.` : `Buy at least ${SMALLEST_SALE} units.`;
  const asked = listing && units ? priceOf(listing, units) : null;
  const price = ownPrice === null ? asked : readMoney(ownPrice);
  const each = units ? shareOf(loan.repayment, units, loan.units) : null;
  const total = units ? shareOf(stillOwed(loan), units, loan.units) : null;
  const late = daysLate(loan);

  function says(): Says {
    if (busy) return { mood: "think", text: "Sending your offer to the seller.", dots: true };
    if (sent) return { mood: "happy", text: "Your offer is with the seller. They have 72 hours to answer." };
    if (problem) return { mood: "think", text: "That didn’t go through. Nothing moved." };
    if (loan.status === "default") return { mood: "think", text: "This loan is more than 90 days late, so sales have stopped." };
    if (loan.status === "repaid") return { mood: "happy", text: "This loan is fully repaid. Owners can still collect what’s theirs." };
    if (loan.status === "late") return { mood: "think", text: `This repayment is ${late} ${late === 1 ? "day" : "days"} late. I’ll show it here when it arrives.` };
    if (own) return { mood: "wait", text: "These are your units. I’ll tell you when someone makes an offer." };
    if (!listing) return { mood: "wait", text: "Nobody is selling part of this loan right now." };
    if (!units || !each) return { mood: "wait", text: `Type how many units you want. You can buy ${SMALLEST_SALE} to ${count(listing.units)}.` };
    return { mood: "wait", text: `That’s ${sharePercent(units, loan.units)} of the loan. You’d collect up to ${money(each)} ${EACH_WORDS[loan.every]}.` };
  }

  async function send() {
    if (!listing || !units) return;
    if (ownPrice !== null && !price) return setProblem("Type a price, such as 19,000.");
    const done = await run(() => makeOffer(listing.id, units, ownPrice === null ? undefined : price!));
    if (done) setSent(done.value);
  }

  return (
    <AppPage
      says={says()}
      first={
        <Panel>
          <div className="mb-4 flex flex-wrap gap-2">
            <StatusBadge status={loan.status} />
            <Badge>Checked by trustee</Badge>
            {loan.paused && <Badge>Sales paused</Badge>}
          </div>
          <PageTitle>
            {loan.type} loan, {money(dollars(loan.units))}
          </PageTitle>
          <StatTiles
            className="mt-5"
            stats={[
              { label: "Interest a year", value: percent(loan.rate) },
              { label: REPAID_LABEL[loan.every], value: money(loan.repayment) },
              { label: "Months left", value: String(monthsLeft(loan)) },
            ]}
          />
        </Panel>
      }
    >
      <Panel title={listing ? `${sharePercent(listing.units, loan.units)} is for sale` : "Nothing is for sale"}>
        {listing && <LoanBar kept={sellerUnits - listing.units} sale={listing.units} all={loan.units} label={`${sharePercent(listing.units, loan.units)} of this loan is for sale`} />}
        {!listing ? (
          <p className="text-[17px] text-muted">{loan.paused ? "The admin has paused sales of this loan." : "Post a request in the marketplace and matching loans will show first."}</p>
        ) : own ? (
          <div className="mt-5">
            <PriceSummary
              rows={[
                { label: "You’re selling", value: `${count(listing.units)} units` },
                { label: "Price", value: money(listing.price) },
              ]}
            />
            <Link href={`/sell/${loan.id}`} className={buttonVariants({ variant: "neutral", className: "mt-5" })}>
              Change my listing
            </Link>
          </div>
        ) : sent ? (
          <div className="mt-6">
            <p className="font-display text-xl font-semibold">Offer sent.</p>
            <p className="mt-1 mb-4 text-muted">Nothing moves until the seller accepts and you both sign.</p>
            <Link href="/offers" className={buttonVariants({ size: "lg" })}>
              See my offers
            </Link>
          </div>
        ) : (
          <div className="mt-6">
            <NumberField label="Units to buy" unit={sharePercent(units ?? 0, loan.units)} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => typed && setText(count(typed))} inputMode="numeric" problem={unitsProblem} hint="One unit is $1 of the loan." />
            {ownPrice === null ? (
              <Button variant="neutral" className="mt-3" onClick={() => setOwnPrice(asked ? money(asked).slice(1) : "")}>
                Offer a different price
              </Button>
            ) : (
              <NumberField className="mt-4" label="Your price" unit="USDC" value={ownPrice} onChange={(e) => setOwnPrice(e.target.value)} hint={asked ? `The seller asks ${money(asked)}.` : undefined} />
            )}
            <PriceSummary
              className="mt-5"
              rows={[
                { label: "You pay", value: price ? money(price) : "–" },
                { label: "Your share of the loan", value: units ? sharePercent(units, loan.units) : "–" },
                { label: EACH_LABEL[loan.every], value: each ? `Up to ${money(each)}` : "–" },
                { label: "Total if every repayment arrives", value: total ? money(total) : "–" },
              ]}
            />
            <div className="mt-5 grid gap-3">
              <RiskLine />
              {!viewer ? (
                <LogInButton size="lg" className="w-full">
                  Connect my wallet to buy
                </LogInButton>
              ) : viewer.approved ? (
                <Button size="lg" className="w-full" disabled={busy || !units} onClick={send}>
                  Make offer
                </Button>
              ) : (
                <Link href="/join" className={buttonVariants({ size: "lg", className: "w-full" })}>
                  Join Loaf to buy
                </Link>
              )}
              <div key={problem} className={problem ? "oops" : undefined}>
                <Problem>{problem}</Problem>
              </div>
            </div>
          </div>
        )}
      </Panel>

      {others.length > 0 && (
        <Panel title="More of this loan for sale">
          <ul className="grid gap-2">
            {others.map((one) => (
              <li key={one.id}>
                <ListingRow listing={one} />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <History loan={loan} repayments={repayments} />
    </AppPage>
  );
}

function History({ loan, repayments }: Pick<Props, "loan" | "repayments">) {
  const due = nextDue(loan);
  return (
    <Panel title="Repayments">
      <PriceSummary
        rows={[
          { label: "Next repayment due", value: due ? showDay(due) : "All repaid" },
          { label: "Schedule", value: `${EVERY[loan.every].paid}, ${loan.repayments} in all` },
          { label: "Repaid before joining Loaf", value: `${loan.alreadyRepaid} of ${loan.repayments}` },
          { label: "Secured by", value: loan.securedBy },
        ]}
      />
      {repayments.length ? (
        <ul className="mt-4 grid gap-2">
          {repayments.map(({ amount, tx, at }) => (
            <li key={tx} className="flex items-center justify-between gap-4 rounded-base bg-tile px-4 py-3">
              <span>
                <span className="block font-medium tabular-nums">{money(amount)} arrived</span>
                <span className="block text-sm text-muted">{showDay(at)}</span>
              </span>
              <a href={`https://stellar.expert/explorer/testnet/tx/${tx}`} target="_blank" rel="noreferrer" className="flex min-h-11 items-center text-[15px] underline underline-offset-4">
                See it on Stellar
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[17px] text-muted">No repayments have come in through Loaf yet.</p>
      )}
    </Panel>
  );
}
