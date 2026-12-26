"use client";

import Link from "next/link";
import { useState } from "react";

import { answerOffer } from "@/app/actions";
import { AppPage, type Says } from "@/components/app/crumb-card";
import { PriceSummary } from "@/components/app/price-summary";
import { useAction } from "@/components/app/use-action";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { NumberField } from "@/components/ui/field";
import { PageTitle, Panel, Problem } from "@/components/ui/panel";
import { Sheet } from "@/components/ui/sheet";
import { showTime } from "@/lib/loan";
import type { Offer } from "@/lib/market/offers";
import { count, dollars, feeOf, money, readMoney, sharePercent } from "@/lib/money";
import { turnOf } from "@/lib/turn";

const ENDED: Partial<Record<Offer["status"], string>> = { refused: "Refused", withdrawn: "Taken back", expired: "Ran out of time", done: "Sold" };

export function OffersView({ wallet, offers }: { wallet: string; offers: Offer[] }) {
  const sideOf = (offer: Offer) => (offer.buyer === wallet ? "buyer" : "seller");
  const yours = offers.filter((offer) => turnOf(offer) === sideOf(offer));
  const theirs = offers.filter((offer) => turnOf(offer) && turnOf(offer) !== sideOf(offer));
  const ended = offers.filter((offer) => !turnOf(offer));

  const says: Says = yours.length
    ? { mood: "happy", text: yours.length === 1 ? "One offer is waiting for you." : `${yours.length} offers are waiting for you.` }
    : theirs.length
      ? { mood: "wait", text: "It’s the other side’s turn. They have 72 hours to answer." }
      : { mood: "wait", text: "No offers are open. When you make or get one, it shows here." };

  const group = (title: string, list: Offer[]) =>
    list.length > 0 && (
      <section>
        <h2 className="my-3 text-2xl font-semibold">{title}</h2>
        <ul className="grid gap-3">
          {list.map((offer) => (
            <li key={offer.id}>
              <OfferCard offer={offer} side={sideOf(offer)} />
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <AppPage
      says={says}
      first={
        <Panel>
          <PageTitle>Offers</PageTitle>
          <p className="mt-3 text-[17px] text-muted">{offers.length ? "An offer ends after 72 hours without an answer." : "You haven’t made or received any offers."}</p>
          {!offers.length && (
            <Link href="/market" className={buttonVariants({ size: "lg", className: "mt-5" })}>
              See loans
            </Link>
          )}
        </Panel>
      }
    >
      {offers.length > 0 && (
        <>
          {group("Your turn", yours)}
          {group("Waiting for the other side", theirs)}
          {group("Finished", ended)}
        </>
      )}
    </AppPage>
  );
}

function OfferCard({ offer, side }: { offer: Offer; side: "buyer" | "seller" }) {
  const { listing, units, price, status } = offer;
  const { loan } = listing;
  const { busy, problem, run } = useAction();
  const [countering, setCountering] = useState(false);
  const [text, setText] = useState("");
  const counter = readMoney(text);
  const myTurn = turnOf(offer) === side;
  const other = side === "buyer" ? offer.sellerName : offer.buyerName;
  const answer = (...args: [Parameters<typeof answerOffer>[1], bigint?]) => run(() => answerOffer(offer.id, ...args));

  return (
    <Panel as="article" className="sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-xl font-semibold">
            {loan.type} loan, {money(dollars(loan.units))}
          </h3>
          <p className="mt-1 text-[15px] wrap-anywhere text-muted">{side === "buyer" ? `You’re buying from ${other}` : `${other} wants to buy`}</p>
        </div>
        <Badge variant={status === "done" ? "repaid" : myTurn ? "late" : "plain"}>{ENDED[status] ?? (myTurn ? "Your turn" : "Waiting")}</Badge>
      </div>
      <PriceSummary
        className="mt-4"
        rows={[
          { label: "Units", value: `${count(units)}, or ${sharePercent(units, loan.units)}` },
          { label: status === "countered" ? "Seller’s new price" : "Price", value: money(price) },
          ...(side === "seller" ? [{ label: "You get after our 1% fee", value: money(price - feeOf(price)) }] : []),
        ]}
      />
      {turnOf(offer) && <p className="mt-3 text-sm text-muted">{status === "accepted" ? `Both sign by ${showTime(offer.endsAt)}` : `Answer by ${showTime(offer.endsAt)}`}</p>}
      {(status === "accepted" || status === "done") && (
        <Link href={`/offers/${offer.id}`} className={buttonVariants({ size: "lg", variant: myTurn ? "default" : "neutral", className: "mt-4 w-full" })}>
          {status === "done" ? "See the sale" : myTurn ? "Read and sign" : "See the agreement"}
        </Link>
      )}
      {(status === "waiting" || status === "countered") && (
        <div className="mt-4 flex flex-wrap gap-2">
          {myTurn ? (
            <>
              <Button disabled={busy} onClick={() => answer("accept")}>
                Accept {money(price)}
              </Button>
              <Button variant="neutral" disabled={busy} onClick={() => setCountering(true)}>
                Name another price
              </Button>
              <Button variant="neutral" disabled={busy} onClick={() => answer("refuse")}>
                Refuse
              </Button>
            </>
          ) : (
            <Button variant="neutral" disabled={busy} onClick={() => answer("withdraw")}>
              Take back my offer
            </Button>
          )}
        </div>
      )}
      {!countering && <Problem>{problem}</Problem>}
      <Sheet open={countering} onClose={() => setCountering(false)} title="Name another price">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (counter && (await answer("counter", counter))) setCountering(false);
          }}
        >
          <NumberField label={`Price for ${count(units)} units`} unit="USDC" value={text} onChange={(e) => setText(e.target.value)} hint={`The price now is ${money(price)}.`} problem={problem} />
          <Button type="submit" size="lg" className="mt-5 w-full" disabled={busy || !counter}>
            Send my price
          </Button>
        </form>
      </Sheet>
    </Panel>
  );
}
