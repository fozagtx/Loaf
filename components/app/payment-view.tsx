"use client";

import { useState } from "react";

import { AppPage } from "@/components/app/crumb-card";
import { SignButton } from "@/components/app/sign-sheet";
import { StatusBadge } from "@/components/ui/badge";
import { Field, NumberField } from "@/components/ui/field";
import { PageTitle, Panel } from "@/components/ui/panel";
import { daysLate, dueNow, nextDue, showDay, showTime, stillOwed } from "@/lib/loan";
import type { Loan } from "@/lib/market/loans";
import type { Repayment } from "@/lib/market/repayments";
import { dollars, money, readMoney } from "@/lib/money";

export function PaymentView({ wallet, due, past }: { wallet: string; due: Loan[]; past: Repayment[] }) {
  const late = due.filter((loan) => daysLate(loan) > 0).length;
  return (
    <AppPage
      says={
        !due.length
          ? { mood: "happy", text: "Nothing is due. Every loan is repaid." }
          : late
            ? { mood: "think", text: late === 1 ? "One repayment is past its due day." : `${late} repayments are past their due day.` }
            : { mood: "wait", text: "When the bank transfer arrives, send the same amount here. I split it between the owners." }
      }
      first={
        <Panel>
          <PageTitle>Payment desk</PageTitle>
          <p className="mt-3 text-[17px] text-muted">{due.length === 1 ? "1 loan is being repaid." : `${due.length} loans are being repaid.`}</p>
        </Panel>
      }
    >
      {due.map((loan) => (
        // A new key after each repayment, so the next one starts with an empty reference.
        <Due key={`${loan.id}-${loan.received}`} loan={loan} wallet={wallet} />
      ))}
      <Panel title="Past repayments">
        {past.length ? (
          <ul className="divide-y divide-border">
            {past.map(({ tx, type, amount, reference, at }) => (
              <li key={tx} className="flex items-center justify-between gap-4 py-3">
                <span className="min-w-0">
                  <span className="block font-medium">{type}</span>
                  <span className="block text-sm wrap-anywhere text-muted">
                    {reference}, {showTime(at)}
                  </span>
                </span>
                <span className="font-display text-xl font-semibold tabular-nums">{money(amount)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[17px] text-muted">You haven’t sent any repayments yet.</p>
        )}
      </Panel>
    </AppPage>
  );
}

function Due({ loan, wallet }: { loan: Loan; wallet: string }) {
  const [text, setText] = useState(money(dueNow(loan)).slice(1));
  const [reference, setReference] = useState("");
  const amount = readMoney(text);
  const tooMuch = amount !== null && amount > stillOwed(loan);
  const days = daysLate(loan);
  const next = nextDue(loan)!;
  return (
    <Panel as="article">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl leading-tight font-semibold">
            {loan.type} loan, {money(dollars(loan.units))}
          </h2>
          <p className="mt-1 text-[15px] text-muted">
            {money(dueNow(loan))} due {showDay(next)}
            {days > 0 && `, ${days} ${days === 1 ? "day" : "days"} ago`}. Loan {loan.id.slice(0, 8)}.
          </p>
        </div>
        <StatusBadge status={loan.status} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label="Amount that arrived" unit="USDC" value={text} onChange={(e) => setText(e.target.value)} problem={tooMuch ? `This loan only has ${money(stillOwed(loan))} left to repay.` : amount ? null : "Type an amount, such as 4,500."} />
        <Field label="Bank reference" value={reference} maxLength={60} onChange={(e) => setReference(e.target.value)} hint="Each one works once, so nothing is sent twice." />
      </div>
      <SignButton
        wallet={wallet}
        jobs={amount ? [{ do: "repay", loan: loan.id, amount, reference: reference.trim() }] : []}
        disabled={!amount || tooMuch || !reference.trim()}
        className="mt-4"
        title="Send this repayment"
        body="The money leaves your wallet and is split between the loan’s owners by the units they hold."
        rows={[
          { label: "You send", value: amount ? money(amount) : "–" },
          { label: "Bank reference", value: reference.trim() },
        ]}
      >
        Send the repayment
      </SignButton>
    </Panel>
  );
}
