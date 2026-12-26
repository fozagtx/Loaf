import { createHmac } from "node:crypto";

import { CHECKS, type Check } from "@/lib/checks";
import type { Db } from "@/lib/db";
import { dueDates, statusOf, STATUSES, type Every, type LoanType, type Status } from "@/lib/loan";
import { Problem } from "@/lib/problem";
import type { Call, ChainLoan } from "@/lib/stellar/types";

import { requireApproved, requireDesk, type Context } from "./context";

export type Loan = {
  id: string;
  lender: string;
  type: LoanType;
  securedBy: string;
  units: number;
  rate: number;
  repayment: bigint;
  every: Every;
  firstDue: string;
  repayments: number;
  alreadyRepaid: number;
  file: string;
  fingerprint: string;
  state: "draft" | "checking" | "approved" | "refused";
  reason: string | null;
  token: string | null;
  received: bigint;
  status: Status;
  paused: boolean;
  createdAt: Date;
  readAt: Date | null;
};

/** The columns every loan query asks for. */
export const LOAN = `l.id, l.lender, l.type, l.secured_by, l.units, l.rate, l.repayment::text, l.every, l.first_due, l.repayments, l.already_repaid,
  l.file, l.fingerprint, l.state, l.reason, l.token, l.received::text, l.paused, l.created_at as loan_created_at, l.read_at`;

export function loanFrom(row: Record<string, unknown>): Loan {
  const loan = {
    id: row.id,
    lender: row.lender,
    type: row.type,
    securedBy: row.secured_by,
    units: row.units,
    rate: row.rate,
    repayment: BigInt(row.repayment as string),
    every: row.every,
    firstDue: row.first_due,
    repayments: row.repayments,
    alreadyRepaid: row.already_repaid,
    file: row.file,
    fingerprint: row.fingerprint,
    state: row.state,
    reason: row.reason,
    token: row.token,
    received: BigInt(row.received as string),
    paused: row.paused,
    createdAt: row.loan_created_at,
    readAt: row.read_at,
  } as Omit<Loan, "status">;
  // Worked out from the dates each time, so it is right even when nobody has touched the loan for weeks.
  return { ...loan, status: statusOf(loan) };
}

export async function loanById(db: Db, id: string): Promise<Loan | null> {
  const [row] = await db.query(`select ${LOAN} from loans l where l.id = $1`, [id]);
  return row ? loanFrom(row) : null;
}

/** The same borrower and loan number always make the same ID, and nobody can work back from it to the borrower. */
export function loanId(secret: string, borrowerId: string, loanNumber: string) {
  const plain = (text: string) => text.normalize("NFKC").toUpperCase().replaceAll(/[^\p{L}\p{N}]/gu, "");
  return createHmac("sha256", secret).update(JSON.stringify(["loan", plain(borrowerId), plain(loanNumber)])).digest("hex");
}

export type LoanForm = Pick<Loan, "type" | "securedBy" | "units" | "rate" | "repayment" | "every" | "firstDue" | "repayments" | "alreadyRepaid" | "file"> & { borrowerId: string; loanNumber: string };

const termsOf = (loan: Pick<Loan, "units" | "repayment" | "rate" | "alreadyRepaid" | "firstDue" | "every" | "repayments">) => ({
  units: loan.units,
  repayment: loan.repayment,
  dueDates: dueDates(loan),
  rate: loan.rate,
  alreadyRepaid: loan.alreadyRepaid,
});

const registerCall = (loan: Loan): Call => ({ fn: "register_loan", lender: loan.lender, loanId: loan.id, terms: termsOf(loan), file: loan.fingerprint });

/** True when Stellar holds the very loan the database describes. */
export function sameLoan(loan: Loan, onChain: ChainLoan) {
  const mine = termsOf(loan);
  const { terms } = onChain;
  return (
    onChain.lender === loan.lender &&
    onChain.file === loan.fingerprint &&
    terms.units === mine.units &&
    terms.repayment === mine.repayment &&
    terms.rate === mine.rate &&
    terms.alreadyRepaid === mine.alreadyRepaid &&
    terms.dueDates.length === mine.dueDates.length &&
    terms.dueDates.every((date, i) => date.getTime() === mine.dueDates[i].getTime())
  );
}

const TWICE = "This loan is already on Loaf. The same loan can’t be added twice.";

/** Saves the form and gives back what the lender has to sign. Nothing to sign means it already reached Stellar. */
export async function prepareLoan(context: Context, form: LoanForm): Promise<{ id: string; toSign: string | null }> {
  const { db, chain, wallet, secret } = context;
  if ((await requireApproved(context)).role !== "lender") throw new Problem("You joined as a buyer. Only lenders can add loans.");
  if (statusOf({ ...form, received: 0n }, context.now()) === "default") throw new Problem("This loan is more than 90 days late, so it can’t be sold. Check the first due date and the repayments made so far.");
  const [file] = await db.query<{ fingerprint: string }>("select fingerprint from files where id = $1 and owner = $2 and kind = 'loan'", [form.file, wallet]);
  if (!file) throw new Problem("Add the loan agreement first.");

  const id = loanId(secret, form.borrowerId, form.loanNumber);
  const [before, onChain] = await Promise.all([loanById(db, id), chain.loan(id)]);
  if (onChain) {
    // The lender signed, but the page closed before the answer came back.
    if (before?.state === "draft" && before.lender === wallet && sameLoan(before, onChain)) {
      await db.query("update loans set state = 'checking' where id = $1", [id]);
      return { id, toSign: null };
    }
    throw new Problem(TWICE);
  }
  if (before && before.state !== "draft" && before.state !== "refused") throw new Problem(TWICE);

  await db.query(
    `insert into loans (id, lender, type, secured_by, units, rate, repayment, every, first_due, repayments, already_repaid, file, fingerprint, state)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'draft')
     on conflict (id) do update set lender = excluded.lender, type = excluded.type, secured_by = excluded.secured_by, units = excluded.units, rate = excluded.rate,
       repayment = excluded.repayment, every = excluded.every, first_due = excluded.first_due, repayments = excluded.repayments, already_repaid = excluded.already_repaid,
       file = excluded.file, fingerprint = excluded.fingerprint, state = 'draft', reason = null, checks = '{}'
     where loans.state in ('draft', 'refused')`,
    [id, wallet, form.type, form.securedBy, form.units, form.rate, form.repayment.toString(), form.every, form.firstDue, form.repayments, form.alreadyRepaid, form.file, file.fingerprint],
  );
  const loan = (await loanById(db, id))!;
  return { id, toSign: await chain.prepare(registerCall(loan), wallet) };
}

export async function finishLoan({ db, chain, wallet }: Context, id: string, signed: string) {
  const loan = await loanById(db, id);
  if (loan?.lender !== wallet || loan.state !== "draft") throw new Problem("This loan isn’t waiting for your signature.");
  await chain.send(signed, wallet, registerCall(loan));
  await db.query("update loans set state = 'checking' where id = $1", [id]);
}

export type WaitingLoan = Loan & { lenderName: string; fileName: string; checks: Check[] };

/** What is on the trustee's desk, the oldest first. */
export async function waitingLoans(context: Context): Promise<WaitingLoan[]> {
  requireDesk(context, "trustee");
  const rows = await context.db.query(
    `select ${LOAN}, l.checks, m.name as lender_name, f.name as file_name from loans l join members m on m.wallet = l.lender join files f on f.id = l.file where l.state = 'checking' order by l.created_at`,
  );
  return rows.map((row) => ({ ...loanFrom(row), lenderName: row.lender_name as string, fileName: row.file_name as string, checks: row.checks as Check[] }));
}

async function waitingLoan(context: Context, id: string) {
  requireDesk(context, "trustee");
  const loan = await loanById(context.db, id);
  if (loan?.state !== "checking") throw new Problem("This loan isn’t waiting for a check.");
  return loan;
}

export async function saveChecks(context: Context, id: string, checks: Check[]) {
  await waitingLoan(context, id);
  await context.db.query("update loans set checks = $2 where id = $1", [id, checks]);
}

export async function prepareApproval(context: Context, id: string) {
  const loan = await waitingLoan(context, id);
  const [{ checks }] = await context.db.query<{ checks: string[] }>("select checks from loans where id = $1", [id]);
  if (!Object.keys(CHECKS).every((check) => checks.includes(check))) throw new Problem("Finish all three checks first.");
  const onChain = await context.chain.loan(id);
  if (onChain?.token) {
    // The trustee signed, but the page closed before the answer came back.
    await syncLoan(context, id);
    throw new Problem("You already approved this loan. Reload the page.");
  }
  if (!onChain || !sameLoan(loan, onChain)) throw new Problem("The numbers on this page don’t match the ones the lender signed. Don’t approve this loan.");
  return context.chain.prepare({ fn: "approve_loan", loanId: id }, context.wallet);
}

export async function finishApproval(context: Context, id: string, signed: string) {
  await waitingLoan(context, id);
  await context.chain.send(signed, context.wallet, { fn: "approve_loan", loanId: id });
  await syncLoan(context, id);
}

export async function prepareRefusal(context: Context, id: string) {
  const loan = await waitingLoan(context, id);
  if (!(await context.chain.loan(id))) {
    await context.db.query("update loans set state = 'refused', reason = $2 where id = $1", [id, loan.reason ?? "The trustee refused this loan. Ask them why."]);
    throw new Problem("You already refused this loan. Reload the page.");
  }
  return context.chain.prepare({ fn: "refuse_loan", loanId: id }, context.wallet);
}

export async function finishRefusal(context: Context, id: string, reason: string, signed: string) {
  await waitingLoan(context, id);
  // Saved first, so the reason isn't lost if the answer from Stellar is.
  await context.db.query("update loans set reason = $2 where id = $1", [id, reason]);
  await context.chain.send(signed, context.wallet, { fn: "refuse_loan", loanId: id });
  await context.db.query("update loans set state = 'refused' where id = $1", [id]);
}

/** Reads a loan from Stellar and puts the database right: units, balances, status and listings. */
export async function syncLoan({ db, chain }: Pick<Context, "db" | "chain">, id: string) {
  const onChain = await chain.loan(id);
  if (!onChain) return;
  const { token } = onChain;
  if (!token) {
    await db.query("update loans set state = 'checking', read_at = now() where id = $1 and state = 'draft'", [id]);
    return;
  }
  const known = await db.query<{ wallet: string }>("select wallet from owners where loan = $1", [id]);
  const [owners, paused] = await Promise.all([chain.owners(token), chain.isPaused(token)]);
  // Someone who sold everything can still have money to collect.
  const wallets = [...new Set([...owners, ...known].map((owner) => owner.wallet))];
  const rows = await Promise.all(
    wallets.map(async (wallet) => {
      const [ready, frozen] = await Promise.all([chain.toCollect(id, wallet), chain.isFrozen(token, wallet)]);
      return { wallet, ready, frozen, units: owners.find((owner) => owner.wallet === wallet)?.units ?? 0 };
    }),
  );

  await db.transaction(async (tx) => {
    await tx.query("update loans set state = 'approved', token = $2, received = $3, status = $4, paused = $5, read_at = now() where id = $1", [id, token, onChain.received.toString(), onChain.status, paused]);
    for (const { wallet, units, ready, frozen } of rows) {
      await tx.query(
        `insert into owners (loan, wallet, units, ready, frozen) values ($1, $2, $3, $4, $5)
         on conflict (loan, wallet) do update set units = excluded.units, ready = excluded.ready, frozen = excluded.frozen`,
        [id, wallet, units, ready.toString(), frozen],
      );
    }
    // A listing can't stay open for units its seller no longer has, or for a loan that can't be sold.
    await tx.query(
      `update listings s set status = 'closed' where s.loan = $1 and s.status = 'open'
         and ($2 or s.units > coalesce((select units from owners o where o.loan = s.loan and o.wallet = s.seller), 0))`,
      [id, STATUSES.indexOf(onChain.status) >= 2],
    );
  });
}

/** Reads the loan again if the last look was a while ago. If Stellar is slow or down, the saved copy still shows. */
export async function freshLoan(context: Pick<Context, "db" | "chain">, id: string, olderThan = 20_000) {
  const loan = await loanById(context.db, id);
  if (!loan || loan.state === "refused" || (loan.readAt && Date.now() - loan.readAt.getTime() < olderThan)) return loan;
  try {
    await syncLoan(context, id);
  } catch (error) {
    console.error("Couldn't read a loan from Stellar.", (error as Error).message);
    return loan;
  }
  return loanById(context.db, id);
}
