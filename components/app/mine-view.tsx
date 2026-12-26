"use client";

import Link from "next/link";
import { useState } from "react";

import { AppPage, type Says } from "@/components/app/crumb-card";
import { PriceSummary } from "@/components/app/price-summary";
import { SignButton } from "@/components/app/sign-sheet";
import { Cheer } from "@/components/fx/cheer";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { PageTitle, Panel } from "@/components/ui/panel";
import { StatTiles } from "@/components/ui/stat-tile";
import { daysLate, nextDue, showDay, SMALLEST_SALE } from "@/lib/loan";
import type { Owned } from "@/lib/market/repayments";
import { count, dollars, money, sharePercent } from "@/lib/money";
import { playSound, readySound } from "@/lib/sound";

export function MineView({ wallet, loans }: { wallet: string; loans: Owned[] }) {
  const [collected, setCollected] = useState<{ amount: bigint; times: number } | null>(null);
  const sum = (of: (one: Owned) => bigint) => loans.reduce((total, one) => total + of(one), 0n);
  const collectable = loans.filter((one) => one.ready > 0n && !one.frozen);
  const ready = collectable.reduce((total, one) => total + one.ready, 0n);
  const units = loans.reduce((total, one) => total + one.units, 0);
  const late = loans.find(({ loan }) => loan.status === "late" || loan.status === "default");
  const sellable = loans.filter((one) => one.units >= SMALLEST_SALE && one.loan.status !== "repaid" && one.loan.status !== "default");
  const next = loans.flatMap(({ loan, units }) => (units && nextDue(loan)) || []).sort((a, b) => a.getTime() - b.getTime())[0];

  const celebrate = (amount: bigint) => () => {
    setCollected((now) => ({ amount, times: (now?.times ?? 0) + 1 }));
    playSound("right");
  };

  const says: Says = collected
    ? { mood: "happy", text: `${money(collected.amount)} is in your wallet.` }
    : ready > 0n
      ? { mood: "happy", text: "A repayment came in!" }
      : late
        ? { mood: "think", text: `The ${late.loan.type.toLowerCase()} repayment is ${daysLate(late.loan)} days late. I’ll show it here when it arrives.` }
        : !units
          ? { mood: "wait", text: "You don’t own part of a loan yet. When you do, you collect here." }
          : { mood: "wait", text: next ? `The next repayment is due on ${showDay(next)}.` : "Every repayment has arrived." };

  return (
    <AppPage
      says={says}
      first={
        <Panel>
          {collected && <Cheer key={collected.times} />}
          <PageTitle>My loans</PageTitle>
          <StatTiles
            className="mt-5"
            stats={[
              { label: "Ready to collect", value: money(ready) },
              { label: "Units you own", value: count(units) },
              { label: "Collected so far", value: money(sum((one) => one.collected)) },
            ]}
          />
          <div className="mt-4 grid gap-3" onPointerDown={readySound}>
            {ready > 0n && (
              <SignButton
                wallet={wallet}
                jobs={collectable.map(({ loan }) => ({ do: "collect", loan: loan.id }))}
                variant="highlight"
                size="lg"
                className="w-full"
                title={`Collect ${money(ready)}`}
                body={collectable.length > 1 ? `This money is yours. It comes from ${collectable.length} loans, so your wallet asks you to sign ${collectable.length} times.` : "This money is yours. It goes straight to your wallet, and you keep your units."}
                rows={[{ label: "You get", value: money(ready) }]}
                onDone={celebrate(ready)}
              >
                Collect {money(ready)}
              </SignButton>
            )}
            {sellable.length > 0 && (
              <Link href={sellable.length === 1 ? `/sell/${sellable[0].loan.id}` : "/sell"} className={buttonVariants({ variant: "neutral", size: "lg", className: "w-full" })}>
                Sell my units
              </Link>
            )}
            {!loans.length && (
              <Link href="/market" className={buttonVariants({ size: "lg", className: "w-full" })}>
                See loans
              </Link>
            )}
          </div>
        </Panel>
      }
    >
      {loans.map((one) => (
        <OwnedLoan key={one.loan.id} one={one} wallet={wallet} many={collectable.length > 1} onCollected={celebrate(one.ready)} />
      ))}
    </AppPage>
  );
}

function OwnedLoan({ one: { loan, units, ready, collected, frozen, listed }, wallet, many, onCollected }: { one: Owned; wallet: string; many: boolean; onCollected: () => void }) {
  const due = nextDue(loan);
  return (
    <Panel as="article">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-2xl leading-tight font-semibold">
          <Link href={`/loans/${loan.id}`} className="underline-offset-4 hover:underline focus-visible:underline">
            {loan.type} loan, {money(dollars(loan.units))}
          </Link>
        </h2>
        <span className="flex gap-2">
          {frozen && <Badge variant="default">Wallet frozen</Badge>}
          <StatusBadge status={loan.status} />
        </span>
      </div>
      <PriceSummary
        className="mt-4"
        rows={[
          { label: "Units you own", value: `${count(units)}, or ${sharePercent(units, loan.units)}` },
          { label: "Ready to collect", value: money(ready) },
          { label: "Collected so far", value: money(collected) },
          { label: "Next repayment due", value: due ? showDay(due) : "All repaid" },
          ...(listed ? [{ label: "For sale", value: `${count(listed.units)} units for ${money(listed.price)}` }] : []),
        ]}
      />
      {frozen && <p className="mt-3 text-[15px] text-muted">The admin froze your wallet for this loan, so you can’t sell or collect. Your units and money are still yours.</p>}
      {many && ready > 0n && !frozen && (
        <SignButton wallet={wallet} jobs={[{ do: "collect", loan: loan.id }]} className="mt-4" title={`Collect ${money(ready)}`} body="This money is yours. It goes straight to your wallet, and you keep your units." rows={[{ label: "You get", value: money(ready) }]} onDone={onCollected}>
          Collect {money(ready)}
        </SignButton>
      )}
    </Panel>
  );
}
