import type { Db } from "@/lib/db";
import { DAY, MOST_OWNERS, SMALLEST_SALE } from "@/lib/loan";
import { count, priceOf, usdc } from "@/lib/money";
import { Problem } from "@/lib/problem";
import type { SharedCall } from "@/lib/stellar/types";

import { agreementText } from "./agreement";
import { memberOf, requireApproved, type Context } from "./context";
import { fingerprintOf } from "./files";
import { holding, listingById, listingFrom, type Listing } from "./listings";
import { LOAN, syncLoan } from "./loans";

const TIME_TO_ANSWER = 3 * DAY;
/** A little under the contract's 24 hours, so a slow clock can't push it over. */
const SIGNATURE_LASTS = DAY - 10 * 60_000;

export type OfferStatus = "waiting" | "countered" | "accepted" | "refused" | "withdrawn" | "expired" | "done";
export type Offer = { id: string; buyer: string; buyerName: string; sellerName: string; units: number; price: bigint; status: OfferStatus; endsAt: Date; listing: Listing; sellerSigned: boolean };

const OFFER = `o.id as offer_id, o.buyer, o.units as offer_units, o.price::text as offer_price, o.status as offer_status, o.ends_at,
  b.name as buyer_name, m.name as seller_name, a.seller_signature is not null and a.sign_by > now() as seller_signed,
  s.id as listing_id, s.seller, s.units as listing_units, s.price::text as listing_price, s.status as listing_status, ${LOAN}
  from offers o join listings s on s.id = o.listing join loans l on l.id = s.loan join members b on b.wallet = o.buyer join members m on m.wallet = s.seller left join agreements a on a.offer = o.id`;

const OPEN: OfferStatus[] = ["waiting", "countered", "accepted"];

function offerFrom(row: Record<string, unknown>, now: Date): Offer {
  const status = row.offer_status as OfferStatus;
  const endsAt = row.ends_at as Date;
  return {
    id: row.offer_id as string,
    buyer: row.buyer as string,
    buyerName: row.buyer_name as string,
    sellerName: row.seller_name as string,
    units: row.offer_units as number,
    price: BigInt(row.offer_price as string),
    status: OPEN.includes(status) && endsAt < now ? "expired" : status,
    endsAt,
    listing: listingFrom(row),
    sellerSigned: Boolean(row.seller_signed),
  };
}

/** Only the two sides of an offer can see it. */
export async function offerById({ db, wallet, now }: Pick<Context, "db" | "wallet" | "now">, id: string): Promise<Offer | null> {
  const [row] = await db.query(`select ${OFFER} where o.id = $1 and $2 in (o.buyer, s.seller)`, [id, wallet]);
  return row ? offerFrom(row, now()) : null;
}

export async function offersOf({ db, wallet, now }: Pick<Context, "db" | "wallet" | "now">): Promise<Offer[]> {
  const rows = await db.query(`select ${OFFER} where $1 in (o.buyer, s.seller) order by o.created_at desc limit 200`, [wallet]);
  return rows.map((row) => offerFrom(row, now()));
}

/** Whose move it is: they answer the offer, or sign the sale. */
export function turnOf(offer: Offer): "seller" | "buyer" | null {
  if (offer.status === "waiting") return "seller";
  if (offer.status === "countered") return "buyer";
  if (offer.status === "accepted") return offer.sellerSigned ? "buyer" : "seller";
  return null;
}

/** Units of a listing that aren't promised to someone else. */
async function unitsFree(db: Db, listing: Listing, except?: string) {
  const [{ promised }] = await db.query<{ promised: number }>("select coalesce(sum(units), 0)::int as promised from offers where listing = $1 and status = 'accepted' and ends_at > now() and id is distinct from $2::uuid", [listing.id, except ?? null]);
  return listing.units - promised;
}

async function checkSale(db: Db, listing: Listing, buyer: string, units: number, except?: string) {
  if (listing.status !== "open") throw new Problem("These units aren’t for sale any more.");
  if (listing.loan.paused) throw new Problem("The admin has paused sales of this loan.");
  if (listing.loan.status === "default" || listing.loan.status === "repaid") throw new Problem("This loan can’t be sold any more.");
  if (units < SMALLEST_SALE) throw new Problem(`The smallest purchase is ${SMALLEST_SALE} units.`);
  const free = await unitsFree(db, listing, except);
  if (units > free) throw new Problem(free < SMALLEST_SALE ? "All of these units are promised to other buyers." : `Only ${count(free)} units are for sale.`);
  const [{ owners, mine }] = await db.query<{ owners: number; mine: number }>("select count(*)::int as owners, (count(*) filter (where wallet = $2))::int as mine from owners where loan = $1 and units > 0", [listing.loan.id, buyer]);
  if (owners >= MOST_OWNERS && !mine) throw new Problem(`This loan already has ${MOST_OWNERS} owners, which is the most it can have.`);
}

/** Leave the price out to pay what the seller asks. */
export async function makeOffer(context: Context, listingId: string, units: number, price?: bigint) {
  const { db, wallet, now } = context;
  await requireApproved(context);
  const listing = await listingById(db, listingId);
  if (!listing) throw new Problem("These units aren’t for sale any more.");
  if (listing.seller === wallet) throw new Problem("These are your own units.");
  await checkSale(db, listing, wallet, units);
  if ((await holding(db, listing.loan.id, wallet)).frozen) throw new Problem("Your wallet is frozen, so you can’t buy. Ask the admin.");
  const waiting = await db.query("select id from offers where listing = $1 and buyer = $2 and status in ('waiting', 'countered', 'accepted') and ends_at > $3", [listingId, wallet, now()]);
  if (waiting.length) throw new Problem("You already have an offer on these units. Open Offers to change it.");
  const amount = price ?? priceOf(listing, units);
  if (amount <= 0n) throw new Problem("Set a price above zero.");
  const [{ id }] = await db.query<{ id: string }>("insert into offers (listing, buyer, units, price, status, ends_at) values ($1, $2, $3, $4, 'waiting', $5) returning id", [
    listingId,
    wallet,
    units,
    amount.toString(),
    new Date(now().getTime() + TIME_TO_ANSWER),
  ]);
  return id;
}

export type Answer = "accept" | "refuse" | "counter" | "withdraw";

export async function answerOffer(context: Context, id: string, answer: Answer, price?: bigint) {
  const { db, wallet, now } = context;
  await requireApproved(context);
  await db.transaction(async (tx) => {
    // One answer at a time, so two buyers can't both be promised the same units.
    await tx.query("select 1 from listings where id = (select listing from offers where id = $1) for update", [id]);
    const offer = await offerById({ db: tx, wallet, now }, id);
    if (!offer) throw new Problem("You don’t have this offer.");
    if (offer.status === "expired") throw new Problem("This offer has ended. Make a new one.");
    if (offer.status !== "waiting" && offer.status !== "countered") throw new Problem("This offer was already answered.");
    const side = wallet === offer.buyer ? "buyer" : "seller";
    const myTurn = turnOf(offer) === side;
    if (answer === "withdraw") {
      if (myTurn) throw new Problem("It’s your turn. Refuse the offer instead.");
      return tx.query("update offers set status = 'withdrawn' where id = $1", [id]);
    }
    if (!myTurn) throw new Problem("It’s the other side’s turn to answer.");
    if (answer === "refuse") return tx.query("update offers set status = 'refused' where id = $1", [id]);

    await checkSale(tx, offer.listing, offer.buyer, offer.units, id);
    const endsAt = new Date(now().getTime() + TIME_TO_ANSWER);
    if (answer === "counter") {
      if (!price || price <= 0n) throw new Problem("Set a price above zero.");
      if (price === offer.price) throw new Problem("That’s the same price. Accept it, or type a different one.");
      return tx.query("update offers set status = $2, price = $3, ends_at = $4 where id = $1", [id, side === "seller" ? "countered" : "waiting", price.toString(), endsAt]);
    }
    await tx.query("update offers set status = 'accepted', ends_at = $2 where id = $1", [id, endsAt]);
    const lender = await memberOf(tx, offer.listing.loan.lender);
    const text = agreementText(offer, lender!.name, now());
    await tx.query("insert into agreements (offer, text, fingerprint) values ($1, $2, $3)", [id, text, fingerprintOf(text)]);
  });
}

export type Agreement = { text: string; fingerprint: string; signBy: Date | null; sellerSignedAt: Date | null; buyerSignedAt: Date | null; tx: string | null };
type Kept = Agreement & { sellerEntry: string | null; sellerSignature: string | null };

async function agreementOf(db: Db, offer: string): Promise<Kept | null> {
  const [row] = await db.query<Kept>(
    `select text, fingerprint, sign_by as "signBy", seller_entry as "sellerEntry", seller_signature as "sellerSignature", seller_signed_at as "sellerSignedAt", buyer_signed_at as "buyerSignedAt", tx from agreements where offer = $1`,
    [offer],
  );
  return row ?? null;
}

/** An accepted offer with its agreement. If the sale already went through on Stellar, this notices and saves it. */
export async function deal(context: Context, id: string): Promise<{ offer: Offer; agreement: Agreement | null } | null> {
  const offer = await offerById(context, id);
  if (!offer) return null;
  const kept = await agreementOf(context.db, id);
  if (offer.status !== "done" && kept?.sellerSignature) {
    const sale = await context.chain.sale(kept.fingerprint).catch(() => null);
    if (sale) {
      await saveSale(context, offer, null);
      return deal(context, id);
    }
  }
  if (!kept) return { offer, agreement: null };
  const { text, fingerprint, signBy, sellerSignedAt, buyerSignedAt, tx } = kept;
  return { offer, agreement: { text, fingerprint, signBy, sellerSignedAt, buyerSignedAt, tx } };
}

async function openDeal(context: Context, id: string, side: "seller" | "buyer") {
  await requireApproved(context);
  const offer = await offerById(context, id);
  const agreement = offer && (await agreementOf(context.db, id));
  if (!offer || !agreement || context.wallet !== (side === "seller" ? offer.listing.seller : offer.buyer)) throw new Problem("This sale isn’t waiting for your signature.");
  if (offer.status === "done") throw new Problem("This sale is already finished.");
  if (offer.status !== "accepted") throw new Problem("This offer has ended. Make a new one.");
  return { offer, agreement };
}

const saleCall = (offer: Offer, agreement: Agreement, signBy: Date): Extract<SharedCall, { fn: "settle" }> => ({
  fn: "settle",
  sale: { loanId: offer.listing.loan.id, seller: offer.listing.seller, buyer: offer.buyer, units: offer.units, price: offer.price, agreement: agreement.fingerprint, signBy },
});

/** The seller signs first. Nothing moves until the buyer signs too. */
export async function askSeller(context: Context, id: string) {
  const { offer, agreement } = await openDeal(context, id, "seller");
  // Stellar keeps whole seconds.
  const signBy = new Date(Math.floor((context.now().getTime() + SIGNATURE_LASTS) / 1000) * 1000);
  const { entry, toSign } = await context.chain.ask(saleCall(offer, agreement, signBy), context.wallet);
  await context.db.query("update agreements set sign_by = $2, seller_entry = $3, seller_signature = null, seller_signed_at = null where offer = $1", [id, signBy, entry]);
  return toSign;
}

export async function sellerSigned(context: Context, id: string, signature: string) {
  const { agreement } = await openDeal(context, id, "seller");
  if (!agreement.sellerEntry) throw new Problem("Press the button to sign again.");
  const signed = await context.chain.answer(agreement.sellerEntry, signature, context.wallet);
  await context.db.query("update agreements set seller_signature = $2, seller_signed_at = $3 where offer = $1 and seller_entry = $4", [id, signed, context.now(), agreement.sellerEntry]);
}

/** Everything the buyer needs is checked before their wallet opens. */
export async function askBuyer(context: Context, id: string) {
  const { offer, agreement } = await openDeal(context, id, "buyer");
  if (!agreement.sellerSignature || !agreement.signBy || agreement.signBy < context.now()) throw new Problem("The seller has to sign first. Their signature lasts 24 hours.");
  const balance = await context.chain.usdc(context.wallet);
  if (balance === null) throw new Problem("Your wallet isn’t set up to hold USDC yet. Open your account and press “Set up my wallet”.");
  if (balance < offer.price) throw new Problem(`You need ${usdc(offer.price)} USDC and your wallet has ${usdc(balance)}.`);
  return context.chain.prepare(saleCall(offer, agreement, agreement.signBy), context.wallet, agreement.sellerSignature);
}

export async function buyerSigned(context: Context, id: string, signed: string) {
  const { offer, agreement } = await openDeal(context, id, "buyer");
  if (!agreement.signBy) throw new Problem("The seller has to sign first.");
  const { hash } = await context.chain.send(signed, context.wallet, saleCall(offer, agreement, agreement.signBy));
  await saveSale(context, offer, hash);
}

async function saveSale(context: Context, offer: Offer, tx: string | null) {
  await context.db.transaction(async (db) => {
    const changed = await db.query("update offers set status = 'done' where id = $1 and status <> 'done' returning id", [offer.id]);
    if (!changed.length) return;
    await db.query("update agreements set buyer_signed_at = $2, tx = $3 where offer = $1", [offer.id, context.now(), tx]);
    // What is left of the listing stays for sale at the same price for each unit.
    await db.query(
      `update listings set units = units - $2, price = price * (units - $2) / units, status = case when units - $2 < $3 then 'sold' else status end where id = $1 and units >= $2`,
      [offer.listing.id, offer.units, SMALLEST_SALE],
    );
  });
  await syncLoan(context, offer.listing.loan.id).catch((error) => console.error("Couldn't read a loan after its sale.", (error as Error).message));
}
