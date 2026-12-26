import type { Db } from "@/lib/db";
import { mostForSale, monthsLeft, SMALLEST_SALE, type Every, type LoanType } from "@/lib/loan";
import { count } from "@/lib/money";
import { Problem } from "@/lib/problem";

import { requireApproved, type Context } from "./context";
import { LOAN, loanById, loanFrom, type Loan } from "./loans";

export type Listing = { id: string; seller: string; units: number; price: bigint; status: "open" | "sold" | "closed"; loan: Loan };

const LISTING = `s.id as listing_id, s.seller, s.units as listing_units, s.price::text as listing_price, s.status as listing_status, ${LOAN}`;

export const listingFrom = (row: Record<string, unknown>): Listing =>
  ({ id: row.listing_id, seller: row.seller, units: row.listing_units, price: BigInt(row.listing_price as string), status: row.listing_status, loan: loanFrom(row) }) as Listing;

export async function listingById(db: Db, id: string) {
  const [row] = await db.query(`select ${LISTING} from listings s join loans l on l.id = s.loan where s.id = $1`, [id]);
  return row ? listingFrom(row) : null;
}

const canSell = (loan: Loan) => !loan.paused && (loan.status === "active" || loan.status === "late");

export const listingsOf = async (db: Db, loan: string) =>
  (await db.query(`select ${LISTING} from listings s join loans l on l.id = s.loan where s.status = 'open' and s.loan = $1 order by s.created_at`, [loan])).map(listingFrom).filter((listing) => canSell(listing.loan));

export type Wish = { id: string; mostAmount: number | null; leastRate: number | null; type: LoanType | null; every: Every | null; mostMonths: number | null };

export function matches(loan: Loan, wish: Wish) {
  return (
    (wish.mostAmount === null || loan.units <= wish.mostAmount) &&
    (wish.leastRate === null || loan.rate >= wish.leastRate) &&
    (wish.type === null || loan.type === wish.type) &&
    (wish.every === null || loan.every === wish.every) &&
    (wish.mostMonths === null || monthsLeft(loan) <= wish.mostMonths)
  );
}

/** Every open listing, newest first. The ones that match the viewer's own requests come before the rest. */
export async function market(db: Db, viewer?: string): Promise<(Listing & { matched: boolean })[]> {
  const [rows, wishes] = await Promise.all([
    db.query(`select ${LISTING} from listings s join loans l on l.id = s.loan where s.status = 'open' order by s.created_at desc limit 300`),
    viewer ? wishesOf(db, viewer) : [],
  ]);
  const listings = rows.map(listingFrom).filter((listing) => canSell(listing.loan));
  const marked = listings.map((listing) => ({ ...listing, matched: listing.seller !== viewer && wishes.some((wish) => matches(listing.loan, wish)) }));
  return [...marked.filter((listing) => listing.matched), ...marked.filter((listing) => !listing.matched)];
}

const WISH = `id, most_amount as "mostAmount", least_rate as "leastRate", type, every, most_months as "mostMonths"`;

export const wishesOf = (db: Db, buyer: string) => db.query<Wish>(`select ${WISH} from requests where buyer = $1 and status = 'open' order by created_at desc`, [buyer]);

/** What other people want to buy, for someone deciding what to sell. */
export const openWishes = (db: Db, viewer: string) => db.query<Wish>(`select ${WISH} from requests where buyer <> $1 and status = 'open' order by created_at desc limit 20`, [viewer]);

export async function postWish(context: Context, wish: Omit<Wish, "id">) {
  await requireApproved(context);
  if (Object.values(wish).every((value) => value === null)) throw new Problem("Choose at least one thing you’re looking for.");
  if ((await wishesOf(context.db, context.wallet)).length >= 5) throw new Problem("You already have five requests. Remove one first.");
  await context.db.query("insert into requests (buyer, most_amount, least_rate, type, every, most_months) values ($1, $2, $3, $4, $5, $6)", [context.wallet, wish.mostAmount, wish.leastRate, wish.type, wish.every, wish.mostMonths]);
}

export const closeWish = ({ db, wallet }: Context, id: string) => db.query("update requests set status = 'closed' where id = $1 and buyer = $2", [id, wallet]);

export type Holding = { units: number; ready: bigint; frozen: boolean };

export async function holding(db: Db, loan: string, wallet: string): Promise<Holding> {
  const [row] = await db.query<{ units: number; ready: string; frozen: boolean }>("select units, ready::text, frozen from owners where loan = $1 and wallet = $2", [loan, wallet]);
  return row ? { ...row, ready: BigInt(row.ready) } : { units: 0, ready: 0n, frozen: false };
}

/** The most units this owner can list. The lender always keeps 10% of the loan. */
export const canList = (loan: Loan, wallet: string, units: number) => Math.max(0, wallet === loan.lender ? units - (loan.units - mostForSale(loan.units)) : units);

/** Puts units up for sale. Listing again replaces the old listing. */
export async function list(context: Context, loanId: string, units: number, price: bigint) {
  const { db, wallet } = context;
  await requireApproved(context);
  const loan = await loanById(db, loanId);
  if (loan?.state !== "approved") throw new Problem("The trustee hasn’t approved this loan yet.");
  if (loan.paused) throw new Problem("The admin has paused sales of this loan.");
  if (!canSell(loan)) throw new Problem(loan.status === "repaid" ? "This loan is fully repaid, so there is nothing left to sell." : "This loan is more than 90 days late, so it can’t be sold.");
  const mine = await holding(db, loanId, wallet);
  if (mine.frozen) throw new Problem("Your wallet is frozen, so you can’t sell. Ask the admin.");
  const most = canList(loan, wallet, mine.units);
  if (units < SMALLEST_SALE) throw new Problem(`The smallest sale is ${SMALLEST_SALE} units.`);
  if (units > most) throw new Problem(wallet === loan.lender ? `You can sell up to ${count(most)} units. The lender always keeps 10%.` : `You have ${count(most)} units to sell.`);
  if (price <= 0n) throw new Problem("Set a price above zero.");

  return db.transaction(async (tx) => {
    await stopOffers(tx, "s.loan = $1 and s.seller = $2", [loanId, wallet]);
    await tx.query("update listings set status = 'closed' where loan = $1 and seller = $2 and status = 'open'", [loanId, wallet]);
    const [{ id }] = await tx.query<{ id: string }>("insert into listings (loan, seller, units, price) values ($1, $2, $3, $4) returning id", [loanId, wallet, units, price.toString()]);
    return id;
  });
}

/** Offers on a listing that is going away can't be answered any more. Accepted ones still stand. */
const stopOffers = (db: Db, where: string, values: unknown[]) =>
  db.query(`update offers o set status = 'refused' from listings s where s.id = o.listing and s.status = 'open' and o.status in ('waiting', 'countered') and ${where}`, values);

export async function unlist({ db, wallet }: Context, id: string) {
  await db.transaction(async (tx) => {
    await stopOffers(tx, "s.id = $1 and s.seller = $2", [id, wallet]);
    await tx.query("update listings set status = 'closed' where id = $1 and seller = $2 and status = 'open'", [id, wallet]);
  });
}
