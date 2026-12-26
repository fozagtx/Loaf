import { createHmac } from "node:crypto";

import type { Db } from "@/lib/db";
import { nextDue } from "@/lib/loan";
import { money } from "@/lib/money";
import { Problem } from "@/lib/problem";
import type { Call } from "@/lib/stellar/types";

import { requireDesk, type Context } from "./context";
import { holding, type Holding } from "./listings";
import { LOAN, loanById, loanFrom, syncLoan, type Loan } from "./loans";

/** What is still missing from the next repayment. */
export const dueNow = (loan: Loan) => (loan.status === "repaid" ? 0n : loan.repayment - (loan.received % loan.repayment));

const stillOwed = (loan: Loan) => loan.repayment * BigInt(loan.repayments - loan.alreadyRepaid) - loan.received;

/** Every loan that is still being repaid, the most overdue first. */
export async function repaymentsDue(context: Context) {
  requireDesk(context, "paymentCompany");
  const rows = await context.db.query(`select ${LOAN} from loans l where l.state = 'approved'`);
  return rows
    .map(loanFrom)
    .filter((loan) => loan.status !== "repaid")
    .sort((a, b) => nextDue(a)!.getTime() - nextDue(b)!.getTime());
}

export type Repayment = { loan: string; type: string; amount: bigint; reference: string; tx: string; at: Date };

const repaymentFrom = (row: Record<string, unknown>) => ({ ...row, amount: BigInt(row.amount as string) }) as Repayment;

export async function pastRepayments(context: Context) {
  requireDesk(context, "paymentCompany");
  return (await context.db.query("select r.loan, l.type, r.amount::text, r.reference, r.tx, r.created_at as at from repayments r join loans l on l.id = r.loan order by r.created_at desc limit 100")).map(repaymentFrom);
}

/** A loan's repayment history. The bank reference stays with the payment company. */
export async function repaymentsOf(db: Db, loan: string) {
  return (await db.query("select amount::text, tx, created_at as at from repayments where loan = $1 order by created_at desc", [loan])).map((row) => repaymentFrom(row) as Omit<Repayment, "loan" | "type" | "reference">);
}

/** Stellar is public, so it gets a fingerprint of the bank reference and never the reference itself. */
export const referenceCode = (secret: string, reference: string) => createHmac("sha256", secret).update(JSON.stringify(["bank", reference.normalize("NFKC").toUpperCase().replaceAll(/\s/g, "")])).digest("hex");

export async function prepareRepayment(context: Context, loanId: string, amount: bigint, reference: string) {
  requireDesk(context, "paymentCompany");
  const loan = await loanById(context.db, loanId);
  if (loan?.state !== "approved") throw new Problem("This loan isn’t open for repayments.");
  if (amount > stillOwed(loan)) throw new Problem(`This loan only has ${money(stillOwed(loan))} left to repay.`);
  const code = referenceCode(context.secret, reference);
  if ((await context.db.query("select 1 from repayments where reference_code = $1", [code])).length) throw new Problem("That bank reference was already used.");
  const balance = await context.chain.usdc(context.wallet);
  if (balance === null || balance < amount) throw new Problem(`You need ${money(amount)} in USDC and your wallet has ${money(balance ?? 0n)}.`);
  return context.chain.prepare({ fn: "deposit", loanId, amount, reference: code }, context.wallet);
}

export async function finishRepayment(context: Context, loanId: string, amount: bigint, reference: string, signed: string) {
  requireDesk(context, "paymentCompany");
  const code = referenceCode(context.secret, reference);
  const { hash } = await context.chain.send(signed, context.wallet, { fn: "deposit", loanId, amount, reference: code });
  await context.db.query("insert into repayments (reference_code, loan, amount, reference, tx, created_at) values ($1, $2, $3, $4, $5, $6) on conflict do nothing", [code, loanId, amount.toString(), reference, hash, context.now()]);
  await syncLoan(context, loanId);
}

export type Owned = Holding & { loan: Loan; collected: bigint; listed: { id: string; units: number; price: bigint } | null };

/** Every loan someone owns part of, can still collect from, or is adding. */
export async function owned(db: Db, wallet: string): Promise<Owned[]> {
  const rows = await db.query(
    `select ${LOAN}, coalesce(o.units, 0) as owned_units, coalesce(o.ready, 0)::text as ready, coalesce(o.frozen, false) as frozen, s.id as listing_id, s.units as listing_units, s.price::text as listing_price,
       coalesce((select sum(amount) from claims c where c.loan = l.id and c.owner = $1), 0)::text as collected
     from loans l left join owners o on o.loan = l.id and o.wallet = $1 left join listings s on s.loan = l.id and s.seller = $1 and s.status = 'open'
     where l.state <> 'draft' and (o.units > 0 or o.ready > 0 or l.lender = $1 or exists (select 1 from claims c where c.loan = l.id and c.owner = $1))
     order by o.ready desc nulls last, l.created_at desc`,
    [wallet],
  );
  return rows.map((row) => ({
    loan: loanFrom(row),
    units: row.owned_units as number,
    ready: BigInt(row.ready as string),
    frozen: row.frozen as boolean,
    collected: BigInt(String(row.collected).split(".")[0]),
    listed: row.listing_id ? { id: row.listing_id as string, units: row.listing_units as number, price: BigInt(row.listing_price as string) } : null,
  }));
}

const claimCall = (loanId: string, owner: string): Call => ({ fn: "claim", loanId, owner });

export async function prepareClaim(context: Context, loanId: string) {
  const mine = await holding(context.db, loanId, context.wallet);
  if (mine.frozen) throw new Problem("Your wallet is frozen, so you can’t collect. Ask the admin.");
  return context.chain.prepare(claimCall(loanId, context.wallet), context.wallet);
}

export async function finishClaim(context: Context, loanId: string, signed: string): Promise<bigint> {
  const { hash, value } = await context.chain.send(signed, context.wallet, claimCall(loanId, context.wallet));
  const amount = BigInt(value as bigint);
  await context.db.query("insert into claims (tx, loan, owner, amount, created_at) values ($1, $2, $3, $4, $5) on conflict do nothing", [hash, loanId, context.wallet, amount.toString(), context.now()]);
  await syncLoan(context, loanId);
  return amount;
}
