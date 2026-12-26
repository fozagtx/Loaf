"use client";

import Link from "next/link";
import { useState } from "react";

import { list, unlist } from "@/app/actions";
import { AppPage, type Says } from "@/components/app/crumb-card";
import { LoanBar } from "@/components/app/loan-bar";
import { PriceSummary } from "@/components/app/price-summary";
import { useAction } from "@/components/app/use-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { NumberField } from "@/components/ui/field";
import { PageTitle, Panel, Problem } from "@/components/ui/panel";
import { SMALLEST_SALE } from "@/lib/loan";
import type { Listing } from "@/lib/market/listings";
import type { Loan } from "@/lib/market/loans";
import { count, dollars, feeOf, money, readCount, readMoney, sharePercent, shareOf } from "@/lib/money";

type Props = { loan: Loan; units: number; most: number; frozen: boolean; current: Listing | null; wanted: number; lender: boolean };

export function SellView({ loan, units: owned, most, frozen, current, wanted, lender }: Props) {
  const [text, setText] = useState(count(current?.units ?? (lender ? Math.min(most, Math.round(loan.units * 0.4)) : most)));
  const [priceText, setPrice] = useState(current ? money(current.price).slice(1) : "");
  const [listed, setListed] = useState(false);
  const { busy, problem, run, setProblem } = useAction();

  const typed = readCount(text);
  const units = typed && typed >= SMALLEST_SALE && typed <= most ? typed : null;
  const price = readMoney(priceText);
  const stopped = frozen ? "Your wallet is frozen, so you can’t sell. Ask the admin." : loan.paused ? "The admin has paused sales of this loan." : loan.status === "default" ? "This loan is more than 90 days late, so it can’t be sold." : loan.status === "repaid" ? "This loan is fully repaid, so there is nothing left to sell." : most < SMALLEST_SALE ? (lender ? "You only have the 10% that a lender always keeps." : `You need at least ${SMALLEST_SALE} units to sell.`) : null;
  const unitsProblem = units ? null : typed && typed > most ? (lender ? `You can sell up to ${count(most)} units. The lender always keeps 10%.` : `You have ${count(most)} units to sell.`) : `Sell at least ${SMALLEST_SALE} units.`;

  function says(): Says {
    if (stopped) return { mood: "think", text: stopped };
    if (busy) return { mood: "think", text: "Putting it in the marketplace.", dots: true };
    if (listed) return { mood: "happy", text: "Your units are for sale. I’ll show offers on your Offers page." };
    if (!units) return { mood: "wait", text: "Pick how much of your loan to sell." };
    if (!price) return { mood: "wait", text: wanted ? `${wanted === 1 ? "One buyer is" : `${wanted} buyers are`} looking for a loan like this. Set your price.` : `That’s ${sharePercent(units, loan.units)} of the loan. Now set your price.` };
    return { mood: "wait", text: `You’d get ${money(price - feeOf(price))} when someone buys all ${count(units)} units.` };
  }

  async function submit() {
    if (!units) return;
    if (!price) return setProblem("Type a price, such as 19,600.");
    if (await run(() => list(loan.id, units, price))) setListed(true);
  }

  return (
    <AppPage
      says={says()}
      first={
        <Panel>
          <PageTitle>Sell part of your loan</PageTitle>
          <p className="mt-3 mb-5 text-[17px] text-muted">
            {loan.type} loan, {money(dollars(loan.units))}. You own {count(owned)} units.
          </p>
          <LoanBar
            kept={owned - (units ?? 0)}
            sale={units ?? 0}
            all={loan.units}
            label={`You’re selling ${sharePercent(units ?? 0, loan.units)} of this loan`}
            most={Math.floor((most / loan.units) * 10)}
            onPick={stopped || listed || !lender || owned !== loan.units ? undefined : (tenths) => setText(count(Math.min(most, Math.round((loan.units * tenths) / 10))))}
          />
        </Panel>
      }
    >
      {listed ? (
        <Panel title="It’s in the marketplace.">
          <p className="mb-5 text-[17px] text-muted">Buyers can now make you offers. Nothing moves until you accept one and you both sign.</p>
          <Link href={`/loans/${loan.id}`} className={buttonVariants({ size: "lg" })}>
            See my listing
          </Link>
        </Panel>
      ) : stopped ? null : (
        <Panel title={current ? "Change your listing" : "Set your price"}>
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField label="Units to sell" unit={sharePercent(units ?? 0, loan.units)} inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => typed && setText(count(typed))} problem={unitsProblem} hint="One unit is $1 of the loan." />
            <NumberField label="Price for all of them" unit="USDC" placeholder="19,600" value={priceText} onChange={(e) => setPrice(e.target.value)} onBlur={() => price && setPrice(money(price).slice(1))} hint="Buyers can take part of it at the same rate." />
          </div>
          <PriceSummary
            className="mt-5"
            rows={[
              { label: "Price", value: price ? money(price) : "–" },
              { label: "Our 1% fee", value: price ? money(feeOf(price)) : "–" },
              { label: "You get today", value: price ? money(price - feeOf(price)) : "–" },
              { label: "You give up from each repayment", value: units ? money(shareOf(loan.repayment, units, loan.units)) : "–" },
            ]}
          />
          {current && <p className="mt-4 text-[15px] text-muted">Saving a change refuses the offers that are still waiting on the old listing.</p>}
          <Button size="lg" className="mt-5 w-full" disabled={busy || !units} onClick={submit}>
            {current ? "Save my listing" : "Put it up for sale"}
          </Button>
          {current && (
            <Button variant="neutral" className="mt-3 w-full" disabled={busy} onClick={() => run(() => unlist(current.id))}>
              Take it off the marketplace
            </Button>
          )}
          <div key={problem} className={problem ? "oops" : undefined}>
            <Problem>{problem}</Problem>
          </div>
        </Panel>
      )}
    </AppPage>
  );
}
