"use client";

import Link from "next/link";
import { useState } from "react";

import { AppPage, type Says } from "@/components/app/crumb-card";
import { SignButton } from "@/components/app/sign-sheet";
import { Upload, type Uploaded } from "@/components/app/upload";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Field, NumberField, SelectField } from "@/components/ui/field";
import { PageTitle, Panel } from "@/components/ui/panel";
import type { Job } from "@/lib/jobs";
import { EVERY, LOAN_TYPES, MOST_REPAYMENTS, SMALLEST_SALE, usualRepayment, type Every, type LoanType } from "@/lib/loan";
import type { Owned } from "@/lib/market/repayments";
import { count, dollars, money, percent, readCount, readMoney, readRate, USDC } from "@/lib/money";

type Form = Record<"amount" | "rate" | "repayment" | "repayments" | "already" | "firstDue" | "securedBy" | "borrowerId" | "loanNumber", string> & { type: LoanType; every: Every };

const EMPTY: Form = { amount: "", rate: "", repayment: "", repayments: "", already: "0", firstDue: "", securedBy: "", borrowerId: "", loanNumber: "", type: "Shop stock", every: "month" };

/** Reads the form, and says what is wrong with each box. */
function check(form: Form, file: Uploaded | null) {
  const [amount, rate, repayment, repayments] = [readCount(form.amount), readRate(form.rate), readMoney(form.repayment), readCount(form.repayments)];
  const already = form.already.trim() === "0" ? 0 : readCount(form.already);
  const problems: Partial<Record<keyof Form | "file", string>> = {};
  if (!amount || amount < 1_000 || amount > 10_000_000) problems.amount = "Type a whole amount from 1,000 to 10,000,000.";
  if (rate === null) problems.rate = "Type a rate from 0 to 100, such as 14.5.";
  if (!repayment) problems.repayment = "Type the amount of one repayment, such as 4,500.";
  if (!repayments || repayments > MOST_REPAYMENTS) problems.repayments = `Type a number from 1 to ${MOST_REPAYMENTS}.`;
  if (already === null || (repayments && already >= repayments)) problems.already = "This has to be less than the number of repayments.";
  if (!form.firstDue) problems.firstDue = "Pick the day the first repayment was due.";
  if (!form.securedBy.trim()) problems.securedBy = "Say what secures it, such as “a delivery van”.";
  if (!form.borrowerId.trim()) problems.borrowerId = "Type the borrower’s registration or tax number.";
  if (!form.loanNumber.trim()) problems.loanNumber = "Type the number on your loan agreement.";
  if (!file) problems.file = "Add the loan agreement.";
  if (amount && repayment && repayments && repayment * BigInt(repayments) < dollars(amount) && !problems.repayments) problems.repayment = "All the repayments together are less than the loan. Check the numbers.";
  const job: Job | null = Object.keys(problems).length
    ? null
    : {
        do: "addLoan",
        form: { type: form.type, securedBy: form.securedBy.trim(), units: amount!, rate: rate!, repayment: repayment!, every: form.every, firstDue: form.firstDue, repayments: repayments!, alreadyRepaid: already!, file: file!.id, borrowerId: form.borrowerId.trim(), loanNumber: form.loanNumber.trim() },
      };

  // A nudge, not a rule: loans with fees or a balloon don't fit the usual formula.
  let nudge: string | null = null;
  if (amount && rate !== null && repayment && repayments) {
    const usual = usualRepayment(amount, rate, repayments, form.every);
    if (Math.abs(Number(repayment) / Number(USDC) / usual - 1) > 0.05) nudge = `With these numbers a repayment is usually about $${count(Math.round(usual))}. Check it against your agreement.`;
  }
  return { problems, job, nudge };
}

export function AddLoan({ wallet, lender, loans }: { wallet: string; lender: boolean; loans: Owned[] }) {
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState<Uploaded | null>(null);
  const [shown, setShown] = useState(false);
  const [sent, setSent] = useState(false);
  const { problems, job, nudge } = check(form, file);
  const problem = (key: keyof typeof problems) => (shown ? problems[key] : undefined);
  const box = (key: keyof Form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm((now) => ({ ...now, [key]: e.target.value })), problem: problem(key) });

  const waiting = loans.filter(({ loan }) => loan.lender === wallet && loan.state === "checking").length;
  const says: Says = sent
    ? { mood: "happy", text: "Your loan is with the trustee. I’ll show their answer here." }
    : !lender
      ? { mood: "wait", text: "You can sell units you own. Only lenders can add new loans." }
      : shown && !job
        ? { mood: "think", text: "A few boxes need another look. I’ve marked them in red." }
        : nudge
          ? { mood: "think", text: nudge }
          : waiting
            ? { mood: "wait", text: "The trustee is checking your papers. You can add another loan while you wait." }
            : { mood: "wait", text: "Copy the numbers from your loan agreement. The trustee checks them before anything is sold." };

  return (
    <AppPage
      says={says}
      first={
        <Panel>
          <PageTitle>Sell a loan</PageTitle>
          {loans.length > 0 ? (
            <ul className="mt-5 grid gap-2">
              {loans.map((one) => (
                <Mine key={one.loan.id} one={one} wallet={wallet} />
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[17px] text-muted">{lender ? "Add your loan, let the trustee check it, then pick how much to sell." : "You don’t own any units yet."}</p>
          )}
          {!lender && !loans.length && (
            <Link href="/market" className={buttonVariants({ size: "lg", className: "mt-5" })}>
              See loans
            </Link>
          )}
        </Panel>
      }
    >
      {lender && !sent && (
        <Panel title={loans.length ? "Add another loan" : "Add your loan"}>
          <form className="grid gap-5" onSubmit={(e) => e.preventDefault()}>
            <div className="grid gap-5 sm:grid-cols-2">
              <NumberField label="Loan amount" unit="USD" inputMode="numeric" placeholder="50,000" {...box("amount")} />
              <NumberField label="Interest a year" unit="%" placeholder="14.5" {...box("rate")} />
              <NumberField label="One repayment" unit="USD" placeholder="4,500" {...box("repayment")} />
              <NumberField label="Number of repayments" unit="in all" inputMode="numeric" placeholder="12" {...box("repayments")} />
              <SelectField label="How often" value={form.every} onChange={(e) => setForm((now) => ({ ...now, every: e.target.value as Every }))}>
                {Object.entries(EVERY).map(([key, { paid }]) => (
                  <option key={key} value={key}>
                    {paid}
                  </option>
                ))}
              </SelectField>
              <Field label="First repayment was due" type="date" {...box("firstDue")} hint="The very first one, even if it’s in the past." />
              <Field label="Repayments made so far" inputMode="numeric" {...box("already")} />
              <SelectField label="What the loan paid for" value={form.type} onChange={(e) => setForm((now) => ({ ...now, type: e.target.value as LoanType }))} hint="Buyers see this as the loan’s name.">
                {LOAN_TYPES.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </SelectField>
            </div>
            <Field label="What secures it" maxLength={120} placeholder="A delivery van" {...box("securedBy")} hint="Buyers see this. Don’t name the borrower." />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Borrower’s registration number" maxLength={60} {...box("borrowerId")} hint="Private. It stops the same loan being sold twice." />
              <Field label="Loan agreement number" maxLength={60} {...box("loanNumber")} hint="Private. We only keep a code made from it." />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Loan agreement</p>
              <Upload kind="loan" label={file ? "Use a different file" : "Add the PDF"} files={file ? [file] : []} onDone={setFile} />
              {problem("file") && (
                <p role="alert" className="mt-2 text-[15px] text-red">
                  {problem("file")}
                </p>
              )}
              <p className="mt-1.5 text-sm text-muted">Only you, the trustee and the admin can open it.</p>
            </div>
            {job && job.do === "addLoan" ? (
              <SignButton
                wallet={wallet}
                jobs={[job]}
                size="lg"
                className="w-full"
                title="Send it to the trustee"
                body="You’re saying this loan is yours and these numbers are right. No money moves. The loan’s numbers and a code for its papers go on Stellar, where anyone can see them."
                rows={[
                  { label: "Loan", value: money(dollars(job.form.units)) },
                  { label: "Interest a year", value: percent(job.form.rate) },
                  { label: "Repayments", value: `${job.form.repayments} of ${money(job.form.repayment)}` },
                ]}
                onDone={() => {
                  setSent(true);
                  setForm(EMPTY);
                  setFile(null);
                  setShown(false);
                }}
              >
                Send to the trustee
              </SignButton>
            ) : (
              <button type="submit" onClick={() => setShown(true)} className={buttonVariants({ size: "lg", className: "w-full" })}>
                Send to the trustee
              </button>
            )}
          </form>
        </Panel>
      )}
    </AppPage>
  );
}

/** One loan and the next thing to do with it. */
function Mine({ one: { loan, units, listed }, wallet }: { one: Owned; wallet: string }) {
  const progress = {
    draft: "Not sent yet",
    checking: "The trustee is checking the papers",
    refused: `The trustee refused it. ${loan.reason ?? ""}`,
    approved: listed ? `${count(listed.units)} units for sale at ${money(listed.price)}` : `You own ${count(units)} units`,
  }[loan.state];
  const canSell = loan.state === "approved" && units >= SMALLEST_SALE;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-base border border-border px-4 py-3">
      <span className="min-w-0 flex-1 basis-52">
        <span className="block font-medium">
          {loan.type}, {money(dollars(loan.units))}
        </span>
        <span className="block text-sm wrap-anywhere text-muted">{progress}</span>
      </span>
      {canSell ? (
        <Link href={`/sell/${loan.id}`} className={buttonVariants({ variant: listed ? "neutral" : "default" })}>
          {listed ? "Change listing" : loan.lender === wallet ? "Pick how much to sell" : "Sell my units"}
        </Link>
      ) : (
        <Badge variant={loan.state === "checking" ? "late" : loan.state === "refused" ? "default" : "plain"}>{loan.state === "checking" ? "Being checked" : loan.state === "refused" ? "Refused" : "Nothing to sell"}</Badge>
      )}
    </li>
  );
}
