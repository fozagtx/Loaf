"use client";

import { FileText } from "lucide-react";
import { useState } from "react";

import { cancelRecovery, startRecovery } from "@/app/actions";
import { AppPage } from "@/components/app/crumb-card";
import { ReasonButton } from "@/components/app/reason-button";
import { SignButton } from "@/components/app/sign-sheet";
import { useAction } from "@/components/app/use-action";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PageTitle, Panel, Problem } from "@/components/ui/panel";
import { shortWallet } from "@/lib/loan";
import type { Member } from "@/lib/market/context";
import type { Loan } from "@/lib/market/loans";
import type { Applicant } from "@/lib/market/members";
import type { OwnerRow, Recovery } from "@/lib/market/safety";
import { count, dollars, money, sharePercent } from "@/lib/money";

type Props = { wallet: string; people: Applicant[]; loans: (Loan & { owners: OwnerRow[] })[]; recoveries: Recovery[] };

const MEMBER_WORDS: Record<Member["status"], string> = { waiting: "Waiting", approved: "Approved", refused: "Refused", removed: "Removed" };

export function AdminView({ wallet, people, loans, recoveries }: Props) {
  const waiting = people.filter((one) => one.status === "waiting");
  const answered = people.filter((one) => one.status !== "waiting");
  return (
    <AppPage
      says={waiting.length ? { mood: "wait", text: waiting.length === 1 ? "One business wants to join. Read its papers first." : `${waiting.length} businesses want to join. Read their papers first.` } : { mood: "happy", text: "Nobody is waiting for you." }}
      first={
        <Panel>
          <PageTitle>Admin desk</PageTitle>
          {waiting.length ? (
            <ul className="mt-5 grid gap-3">
              {waiting.map((one) => (
                <li key={one.wallet} className="rounded-base border border-border p-4">
                  <Person one={one} />
                  <div className="mt-4 flex flex-wrap gap-2">
                    <SignButton wallet={wallet} jobs={[{ do: "member", wallet: one.wallet, approve: true }]} title={`Approve ${one.name}`} body="Their wallet can then buy, sell and hold units.">
                      Approve
                    </SignButton>
                    <ReasonButton target={{ member: one.wallet }} title={`Refuse ${one.name}`} hint="They read this, so say what to fix." />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[17px] text-muted">No businesses are waiting.</p>
          )}
        </Panel>
      }
    >
      <Loans loans={loans} wallet={wallet} />
      <LostWallets wallet={wallet} recoveries={recoveries} />
      <Panel title="Members">
        {answered.length ? (
          <ul className="grid gap-3">
            {answered.map((one) => (
              <li key={one.wallet} className="flex flex-wrap items-start justify-between gap-3 rounded-base border border-border p-4">
                <Person one={one} />
                {one.status === "approved" ? (
                  <SignButton variant="neutral" wallet={wallet} jobs={[{ do: "member", wallet: one.wallet, approve: false }]} title={`Remove ${one.name}`} body="They can’t buy or receive units any more. They keep the units they have and can still collect.">
                    Remove
                  </SignButton>
                ) : (
                  one.status === "removed" && (
                    <SignButton variant="neutral" wallet={wallet} jobs={[{ do: "member", wallet: one.wallet, approve: true }]} title={`Approve ${one.name} again`} body="Their wallet can buy, sell and hold units again.">
                      Approve again
                    </SignButton>
                  )
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[17px] text-muted">No members yet.</p>
        )}
      </Panel>
    </AppPage>
  );
}

function Person({ one }: { one: Applicant }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-2 text-[17px] font-medium wrap-anywhere">
        {one.name}
        <Badge variant={one.status === "approved" ? "active" : one.status === "waiting" ? "late" : "default"}>{MEMBER_WORDS[one.status]}</Badge>
      </p>
      <p className="mt-1 text-sm break-all text-muted">
        {one.role === "lender" ? "Lender" : "Buyer"}, {one.wallet}
      </p>
      {one.reason && <p className="mt-1 text-sm wrap-anywhere text-muted">Reason: {one.reason}</p>}
      <ul className="mt-2 flex flex-wrap gap-x-4">
        {one.files.map(({ id, name }) => (
          <li key={id}>
            <a href={`/api/files/${id}`} download className="flex min-h-11 items-center gap-2 text-[15px] wrap-anywhere underline underline-offset-4">
              <FileText aria-hidden="true" className="size-4 shrink-0" />
              {name}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Loans({ loans, wallet }: Pick<Props, "loans" | "wallet">) {
  return (
    <Panel title="Loans">
      {loans.length ? (
        <ul className="grid gap-3">
          {loans.map((loan) => (
            <li key={loan.id} className="rounded-base border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="flex flex-wrap items-center gap-2 text-[17px] font-medium">
                  {loan.type}, {money(dollars(loan.units))}
                  <StatusBadge status={loan.status} />
                </p>
                <SignButton
                  variant={loan.paused ? "default" : "neutral"}
                  wallet={wallet}
                  jobs={[{ do: "switch", loan: loan.id, change: { fn: loan.paused ? "unpause" : "pause" } }]}
                  title={loan.paused ? "Start sales again" : "Pause sales"}
                  body={loan.paused ? "Owners can sell units of this loan again." : "Nobody can sell or move units of this loan. Repayments still arrive, and owners can still collect."}
                >
                  {loan.paused ? "Start sales again" : "Pause sales"}
                </SignButton>
              </div>
              <ul className="mt-3 divide-y divide-border border-t border-border">
                {loan.owners.map((owner) => (
                  <li key={owner.wallet} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <span className="text-[15px]">
                      <span className="font-medium">{owner.name ?? "Unknown"}</span>, {shortWallet(owner.wallet)}
                      <span className="block text-sm text-muted">
                        {count(owner.units)} units, {sharePercent(owner.units, loan.units)}
                      </span>
                    </span>
                    <SignButton
                      variant={owner.frozen ? "default" : "neutral"}
                      wallet={wallet}
                      jobs={[{ do: "switch", loan: loan.id, change: { fn: owner.frozen ? "unfreeze" : "freeze", wallet: owner.wallet } }]}
                      title={owner.frozen ? "Unfreeze this wallet" : "Freeze this wallet"}
                      body={owner.frozen ? "It can sell and collect again." : "It can’t sell or collect from this loan until you unfreeze it. Its units and money stay where they are."}
                    >
                      {owner.frozen ? "Unfreeze" : "Freeze"}
                    </SignButton>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[17px] text-muted">No loans are approved yet.</p>
      )}
    </Panel>
  );
}

function LostWallets({ wallet, recoveries }: Pick<Props, "wallet" | "recoveries">) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const { busy, problem, run } = useAction();
  return (
    <Panel title="Lost wallets">
      <p className="mb-4 max-w-prose text-[17px] text-muted">Moves a lost wallet’s units and money to a new one. The owner joins again with the new wallet first. The trustee signs, then you do.</p>
      {recoveries.length > 0 && (
        <ul className="mb-5 grid gap-3">
          {recoveries.map((one) => (
            <li key={one.id} className="rounded-base border border-border p-4">
              <p className="font-medium">
                {one.oldName ?? shortWallet(one.oldWallet)}, {one.type.toLowerCase()} loan
              </p>
              <p className="mt-1 text-sm text-muted">
                {shortWallet(one.oldWallet)} to {shortWallet(one.newWallet)} ({one.newName})
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {(["units", "money"] as const).map((part) =>
                  one[`${part}Done`] ? null : one[`${part}Signed`] ? (
                    <SignButton key={part} wallet={wallet} jobs={[{ do: "recover", recovery: one.id, part }]} title={`Move the ${part}`} body={`The ${part} in the lost wallet move to the new one now. You can’t undo this.`}>
                      Move the {part}
                    </SignButton>
                  ) : (
                    <Badge key={part}>Trustee has to sign for the {part}</Badge>
                  ),
                )}
                {!one.unitsDone && (
                  <Button variant="neutral" disabled={busy} onClick={() => run(() => cancelRecovery(one.id))}>
                    Cancel
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => startRecovery(from.trim(), to.trim()))) {
            setFrom("");
            setTo("");
          }
        }}
      >
        <Field label="Lost wallet" placeholder="G…" value={from} maxLength={60} onChange={(e) => setFrom(e.target.value)} />
        <Field label="New wallet" placeholder="G…" value={to} maxLength={60} onChange={(e) => setTo(e.target.value)} />
        <div>
          <Button type="submit" disabled={busy || !from.trim() || !to.trim()}>
            Ask the trustee to sign
          </Button>
          <Problem>{problem}</Problem>
        </div>
      </form>
    </Panel>
  );
}
