"use client";

import { Check as Tick, FileText } from "lucide-react";

import { saveChecks } from "@/app/actions";
import { AppPage } from "@/components/app/crumb-card";
import { PriceSummary } from "@/components/app/price-summary";
import { ReasonButton } from "@/components/app/reason-button";
import { SignButton } from "@/components/app/sign-sheet";
import { useAction } from "@/components/app/use-action";
import { PageTitle, Panel, Problem } from "@/components/ui/panel";
import { CHECKS, type Check } from "@/lib/checks";
import { EVERY, shortWallet, showDay } from "@/lib/loan";
import type { WaitingLoan } from "@/lib/market/loans";
import type { Recovery } from "@/lib/market/safety";
import { dollars, money, percent } from "@/lib/money";
import { cn } from "@/lib/utils";

export function TrusteeView({ wallet, loans, recoveries }: { wallet: string; loans: WaitingLoan[]; recoveries: Recovery[] }) {
  const toSign = recoveries.filter((one) => (!one.unitsDone && !one.unitsSigned) || (!one.moneyDone && !one.moneySigned));
  return (
    <AppPage
      says={
        loans.length
          ? { mood: "wait", text: "Open the papers, call the borrower, and compare every number. Buyers rely on you." }
          : toSign.length
            ? { mood: "wait", text: "Someone lost their wallet. Check it’s really them before you sign." }
            : { mood: "happy", text: "Nothing is waiting. New loans show up here." }
      }
      first={
        <Panel>
          <PageTitle>Trustee desk</PageTitle>
          <p className="mt-3 text-[17px] text-muted">{loans.length === 1 ? "1 loan to check." : `${loans.length} loans to check.`}</p>
        </Panel>
      }
    >
      {loans.map((loan) => (
        <ToCheck key={loan.id} loan={loan} wallet={wallet} />
      ))}
      {toSign.length > 0 && (
        <Panel title="Lost wallets">
          <ul className="grid gap-3">
            {toSign.map((one) => (
              <li key={one.id} className="rounded-base border border-border p-4">
                <p className="font-medium">
                  {one.oldName ?? shortWallet(one.oldWallet)}, {one.type.toLowerCase()} loan
                </p>
                <p className="mt-1 text-sm break-all text-muted">
                  From {one.oldWallet}
                  <br />
                  to {one.newWallet} ({one.newName})
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(["units", "money"] as const)
                    .filter((part) => !one[`${part}Done`] && !one[`${part}Signed`])
                    .map((part) => (
                      <SignButton key={part} wallet={wallet} jobs={[{ do: "agreeRecovery", recovery: one.id, part }]} title={`Move the ${part}`} body={`You agree that the ${part} in the lost wallet move to the new one. It happens when the admin signs too.`}>
                        Agree to move the {part}
                      </SignButton>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </AppPage>
  );
}

function ToCheck({ loan, wallet }: { loan: WaitingLoan; wallet: string }) {
  const { busy, problem, run } = useAction();
  const all = Object.entries(CHECKS) as [Check, string][];
  const done = all.every(([key]) => loan.checks.includes(key));
  return (
    <Panel as="article" title={`${loan.type} loan, ${money(dollars(loan.units))}`}>
      <PriceSummary
        rows={[
          { label: "Lender", value: loan.lenderName },
          { label: "Interest a year", value: percent(loan.rate) },
          { label: "Repayments", value: `${loan.repayments} of ${money(loan.repayment)}` },
          { label: "Schedule", value: EVERY[loan.every].paid },
          { label: "First repayment due", value: showDay(new Date(`${loan.firstDue}T00:00:00Z`)) },
          { label: "Repaid so far", value: `${loan.alreadyRepaid} of ${loan.repayments}` },
          { label: "Secured by", value: loan.securedBy },
        ]}
      />
      <a href={`/api/files/${loan.file}`} download className="mt-4 flex min-h-12 items-center gap-3 rounded-base bg-tile px-4 py-2 font-medium wrap-anywhere underline-offset-4 hover:underline">
        <FileText aria-hidden="true" className="size-5 shrink-0" />
        Download {loan.fileName}
      </a>
      <ul className="mt-4 grid gap-2">
        {all.map(([key, label]) => {
          const on = loan.checks.includes(key);
          return (
            <li key={key}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                disabled={busy}
                onClick={() => run(() => saveChecks(loan.id, on ? loan.checks.filter((one) => one !== key) : [...loan.checks, key]))}
                className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-base border border-border px-4 py-2 text-left hover:bg-tile focus-visible:ring-2 focus-visible:ring-black focus-visible:outline-hidden"
              >
                <span aria-hidden="true" className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border-2 border-ink", on && "bg-main")}>
                  {on && <Tick className="size-4" strokeWidth={3} />}
                </span>
                {label}
              </button>
            </li>
          );
        })}
      </ul>
      <Problem>{problem}</Problem>
      <div className="mt-5 flex flex-wrap gap-2">
        <SignButton wallet={wallet} jobs={[{ do: "approveLoan", loan: loan.id }]} disabled={!done} title="Approve this loan" body={`You confirm all three checks. The lender gets ${loan.units.toLocaleString("en-US")} units and can start selling.`}>
          Approve the loan
        </SignButton>
        <ReasonButton target={{ loan: loan.id, wallet }} title="Refuse this loan" hint="The lender reads this, so say what to fix." />
      </div>
    </Panel>
  );
}
