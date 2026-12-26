import { DAY } from "@/lib/loan";
import { Problem } from "@/lib/problem";
import type { SharedCall } from "@/lib/stellar/types";

import { memberOf, requireDesk, type Context } from "./context";
import { LOAN, loanById, loanFrom, syncLoan, type Loan } from "./loans";

export type OwnerRow = { wallet: string; name: string | null; units: number; frozen: boolean };

/** Every approved loan and who owns it, for the admin. */
export async function loansAndOwners(context: Context): Promise<(Loan & { owners: OwnerRow[] })[]> {
  requireDesk(context, "admin");
  const rows = await context.db.query<Record<string, unknown> & { owners: OwnerRow[] }>(
    `select ${LOAN}, coalesce((select json_agg(json_build_object('wallet', o.wallet, 'name', m.name, 'units', o.units, 'frozen', o.frozen) order by o.units desc)
       from owners o left join members m on m.wallet = o.wallet where o.loan = l.id and (o.units > 0 or o.ready > 0)), '[]') as owners
     from loans l where l.state = 'approved' order by l.created_at desc`,
  );
  return rows.map((row) => ({ ...loanFrom(row), owners: row.owners }));
}

export type Switch = { fn: "pause" | "unpause" } | { fn: "freeze" | "unfreeze"; wallet: string };

async function switchCall(context: Context, loanId: string, change: Switch) {
  requireDesk(context, "admin");
  const loan = await loanById(context.db, loanId);
  if (!loan?.token) throw new Problem("This loan has no units yet.");
  return "wallet" in change ? { ...change, token: loan.token } : { ...change, token: loan.token, caller: context.wallet };
}

export async function prepareSwitch(context: Context, loanId: string, change: Switch) {
  return context.chain.prepare(await switchCall(context, loanId, change), context.wallet);
}

export async function finishSwitch(context: Context, loanId: string, change: Switch, signed: string) {
  await context.chain.send(signed, context.wallet, await switchCall(context, loanId, change));
  await syncLoan(context, loanId);
}

/** A lost wallet holds two things: units of the loan, and money nobody collected. Each is moved on its own. */
export type Part = "units" | "money";

export type Recovery = {
  id: string;
  loan: string;
  type: string;
  token: string;
  oldWallet: string;
  newWallet: string;
  oldName: string | null;
  newName: string | null;
  unitsDone: boolean;
  moneyDone: boolean;
  unitsSigned: boolean;
  moneySigned: boolean;
};

const RECOVERY = `select r.id, r.loan, l.type, l.token, r.old_wallet as "oldWallet", r.new_wallet as "newWallet", a.name as "oldName", b.name as "newName", r.units_done as "unitsDone", r.money_done as "moneyDone",
  r.units_signature is not null and r.signed_until > now() as "unitsSigned", r.money_signature is not null and r.signed_until > now() as "moneySigned"
  from recoveries r join loans l on l.id = r.loan left join members a on a.wallet = r.old_wallet left join members b on b.wallet = r.new_wallet`;

function requireAdminOrTrustee({ config, wallet }: Context) {
  if (wallet !== config.admin && wallet !== config.trustee) throw new Problem("Your wallet can’t do this.");
}

export async function openRecoveries(context: Context): Promise<Recovery[]> {
  requireAdminOrTrustee(context);
  return context.db.query<Recovery>(`${RECOVERY} where not (r.units_done and r.money_done) order by r.created_at`);
}

async function recoveryById(context: Context, id: string) {
  const [recovery] = await context.db.query<Recovery>(`${RECOVERY} where r.id = $1`, [id]);
  if (!recovery) throw new Problem("That recovery isn’t open any more.");
  return recovery;
}

/** Starts one recovery for each loan the lost wallet has something in. */
export async function startRecovery(context: Context, oldWallet: string, newWallet: string) {
  requireDesk(context, "admin");
  const { db, chain } = context;
  if (oldWallet === newWallet) throw new Problem("The new wallet must be a different one.");
  if ((await memberOf(db, newWallet))?.status !== "approved") throw new Problem("The new wallet has to join and be approved first.");
  const holdings = await db.query<{ loan: string }>("select loan from owners where wallet = $1 and (units > 0 or ready > 0)", [oldWallet]);
  if (!holdings.length) throw new Problem("That wallet has no units and nothing to collect.");
  for (const { loan } of holdings) {
    const { token } = (await loanById(db, loan))!;
    const [owners, ready] = await Promise.all([chain.owners(token!), chain.toCollect(loan, oldWallet)]);
    const units = owners.some((owner) => owner.wallet === oldWallet);
    if (!units && !ready) continue;
    await db.query("insert into recoveries (loan, old_wallet, new_wallet, units_done, money_done) values ($1, $2, $3, $4, $5) on conflict do nothing", [loan, oldWallet, newWallet, !units, !ready]);
  }
}

export const cancelRecovery = async (context: Context, id: string) => {
  requireDesk(context, "admin");
  await context.db.query("delete from recoveries where id = $1 and not units_done", [id]);
};

const recoveryCall = ({ loan, token, oldWallet, newWallet }: Recovery, part: Part): SharedCall =>
  part === "units" ? { fn: "recover", token, oldWallet, newWallet } : { fn: "move_balance", loanId: loan, oldWallet, newWallet };

/** The trustee signs first, and the admin's signature then moves it. Neither can do it alone. */
export async function askTrustee(context: Context, id: string, part: Part) {
  requireDesk(context, "trustee");
  const { entry, toSign } = await context.chain.ask(recoveryCall(await recoveryById(context, id), part), context.wallet);
  await context.db.query(`update recoveries set ${part}_entry = $2, ${part}_signature = null where id = $1`, [id, entry]);
  return toSign;
}

export async function trusteeSigned(context: Context, id: string, part: Part, signature: string) {
  requireDesk(context, "trustee");
  const [kept] = await context.db.query<{ entry: string | null }>(`select ${part}_entry as entry from recoveries where id = $1`, [id]);
  if (!kept?.entry) throw new Problem("Press the button to sign again.");
  const signed = await context.chain.answer(kept.entry, signature, context.wallet);
  await context.db.query(`update recoveries set ${part}_signature = $2, signed_until = $3 where id = $1`, [id, signed, new Date(context.now().getTime() + DAY - 3_600_000)]);
}

export async function prepareRecovery(context: Context, id: string, part: Part) {
  requireDesk(context, "admin");
  const recovery = await recoveryById(context, id);
  if (!recovery[`${part}Signed`]) throw new Problem("The trustee has to sign first. Their signature lasts a day.");
  const [{ signature }] = await context.db.query<{ signature: string }>(`select ${part}_signature as signature from recoveries where id = $1`, [id]);
  return context.chain.prepare(recoveryCall(recovery, part), context.wallet, signature);
}

export async function finishRecovery(context: Context, id: string, part: Part, signed: string) {
  requireDesk(context, "admin");
  const recovery = await recoveryById(context, id);
  await context.chain.send(signed, context.wallet, recoveryCall(recovery, part));
  await context.db.query(`update recoveries set ${part}_done = true where id = $1`, [id]);
  await context.db.query("update listings set status = 'closed' where loan = $1 and seller = $2 and status = 'open'", [recovery.loan, recovery.oldWallet]);
  if (part === "units") {
    // A lender who moves to a new wallet is still the lender, and can still open their loan papers.
    const moved = await context.db.query<{ file: string }>("update loans set lender = $3 where id = $1 and lender = $2 returning file", [recovery.loan, recovery.oldWallet, recovery.newWallet]);
    if (moved.length) await context.db.query("update files set owner = $2 where id = $1", [moved[0].file, recovery.newWallet]);
  }
  await syncLoan(context, recovery.loan);
}
