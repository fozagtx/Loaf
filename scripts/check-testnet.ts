/**
 * Runs the PRD's worked example and its "Done when" list on Stellar's test
 * network. It uses the app's own server rules, an in-memory Postgres, and real
 * signatures from new test wallets.
 *
 *   npm run check:testnet
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

import { Keypair, Operation } from "@stellar/stellar-sdk";

import type { Context } from "@/lib/market/context";
import { saveFile } from "@/lib/market/files";
import { list, market } from "@/lib/market/listings";
import { finishApproval, finishLoan, loanById, prepareApproval, prepareLoan, saveChecks, type LoanForm } from "@/lib/market/loans";
import { finishMember, join, prepareMember } from "@/lib/market/members";
import { answerOffer, askBuyer, askSeller, buyerSigned, deal, makeOffer, sellerSigned } from "@/lib/market/offers";
import { finishClaim, finishRepayment, owned, prepareClaim, prepareRepayment } from "@/lib/market/repayments";
import { askTrustee, finishRecovery, finishSwitch, openRecoveries, prepareRecovery, prepareSwitch, startRecovery, trusteeSigned } from "@/lib/market/safety";
import { DAY } from "@/lib/loan";
import { dollars, money } from "@/lib/money";
import { liveChain } from "@/lib/stellar/live";
import type { Call, SharedCall } from "@/lib/stellar/types";
import { pretendDb } from "@/tests/pretend";

import { deskWallets, fund, giveUsdc, PASSPHRASE, RPC_URL, signsAhead, signsTransaction, submit, usdcOf } from "./testnet";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split("\n").filter(Boolean).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
const desks = deskWallets();
const chain = liveChain({ rpcUrl: RPC_URL, passphrase: PASSPHRASE, usdc: env.NEXT_PUBLIC_USDC_CONTRACT_ID, registry: env.NEXT_PUBLIC_REGISTRY_CONTRACT_ID, swap: env.NEXT_PUBLIC_SWAP_CONTRACT_ID, splitter: env.NEXT_PUBLIC_SPLITTER_CONTRACT_ID });
const db = await pretendDb();
const config = await chain.config();
const as = (wallet: Keypair): Context => ({ db, chain, config, wallet: wallet.publicKey(), secret: randomSecret, now: () => new Date() });
const randomSecret = randomBytes(32).toString("hex");
const [admin, trustee, payer] = [desks.ADMIN, desks.TRUSTEE, desks.PAYMENT_COMPANY];

let failed = 0;
const started = Date.now();
function check(what: string, right: boolean, detail = "") {
  if (!right) failed++;
  console.log(`${right ? "PASS" : "FAIL"}  ${what}${detail ? `  (${detail})` : ""}  ${Math.round((Date.now() - started) / 1000)}s`);
}
async function refused(what: string, work: () => Promise<unknown>, words: RegExp) {
  try {
    await work();
    check(what, false, "it went through");
  } catch (error) {
    const { message } = error as Error;
    check(what, words.test(message), message);
  }
}
const usdc = async (wallet: Keypair) => (await chain.usdc(wallet.publicKey())) ?? 0n;
const signed = async (wallet: Keypair, ask: Promise<string | null>) => signsTransaction(wallet, (await ask)!);

async function newWallets(count: number, amount: number) {
  const wallets = Array.from({ length: count }, () => Keypair.random());
  for (let i = 0; i < count; i += 5) await Promise.all(wallets.slice(i, i + 5).map((wallet) => fund(wallet.publicKey())));
  await Promise.all(wallets.map((wallet) => submit(wallet, Operation.changeTrust({ asset: usdcOf(desks.USDC_ISSUER) }))));
  if (amount) await giveUsdc(desks.USDC_ISSUER, wallets.map((wallet) => [wallet.publicKey(), amount]));
  return wallets;
}
async function apply(wallet: Keypair, name: string, role: "lender" | "buyer") {
  await saveFile(as(wallet), "business", "registration.pdf", Buffer.from("%PDF-1.4 test"));
  await join(as(wallet), { name, role });
}
async function approve(wallet: Keypair) {
  await finishMember(as(admin), wallet.publicKey(), true, await signed(admin, prepareMember(as(admin), wallet.publicKey(), true)));
}
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
async function addLoan(lender: Keypair, change: Partial<LoanForm> = {}) {
  const { id: file } = await saveFile(as(lender), "loan", "agreement.pdf", Buffer.from(`%PDF-1.4 ${randomBytes(4).toString("hex")}`));
  const form: LoanForm = { type: "Shop stock", securedBy: "Shop stock", units: 50_000, rate: 1450, repayment: dollars(4_500), every: "month", firstDue: daysFromNow(20), repayments: 12, alreadyRepaid: 0, file, borrowerId: randomBytes(6).toString("hex"), loanNumber: "1", ...change };
  const { id, toSign } = await prepareLoan(as(lender), form);
  await finishLoan(as(lender), id, signsTransaction(lender, toSign!));
  await saveChecks(as(trustee), id, ["papers", "borrower", "numbers"]);
  await finishApproval(as(trustee), id, await signed(trustee, prepareApproval(as(trustee), id)));
  return { id, form };
}
/** From a listing to two signatures. */
async function sell(loan: string, seller: Keypair, buyer: Keypair, units: number, price: number) {
  const offer = await agree(loan, seller, buyer, units, price);
  await buyerSigned(as(buyer), offer, await signed(buyer, askBuyer(as(buyer), offer)));
  return offer;
}
async function agree(loan: string, seller: Keypair, buyer: Keypair, units: number, price: number) {
  const listing = await list(as(seller), loan, units, dollars(price));
  const offer = await makeOffer(as(buyer), listing, units);
  await answerOffer(as(seller), offer, "accept");
  await sellerSigned(as(seller), offer, signsAhead(seller, await askSeller(as(seller), offer)));
  return offer;
}
async function repay(loan: string, amount: number, reference = randomBytes(6).toString("hex")) {
  await finishRepayment(as(payer), loan, dollars(amount), reference, await signed(payer, prepareRepayment(as(payer), loan, dollars(amount), reference)));
  return reference;
}
const collect = async (loan: string, wallet: Keypair) => finishClaim(as(wallet), loan, await signed(wallet, prepareClaim(as(wallet), loan)));
const sale = (loan: string, seller: Keypair, buyer: Keypair, units: number, price: number): Extract<SharedCall, { fn: "settle" }> => ({
  fn: "settle",
  sale: { loanId: loan, seller: seller.publicKey(), buyer: buyer.publicKey(), units, price: dollars(price), agreement: randomBytes(32).toString("hex"), signBy: new Date(Math.floor(Date.now() / 1000) * 1000 + DAY / 2) },
});
/** Skips the app's own checks, to see what the contracts say by themselves. */
async function straightToStellar(call: Extract<SharedCall, { fn: "settle" }>, seller: Keypair, buyer: Keypair) {
  const { entry, toSign } = await chain.ask(call, seller.publicKey());
  const first = await chain.answer(entry, signsAhead(seller, toSign), seller.publicKey());
  return chain.prepare(call, buyer.publicKey(), first);
}

console.log("Making test wallets…");
const [lender, buyer, poor, stranger, spare] = await newWallets(5, 0);
await giveUsdc(desks.USDC_ISSUER, [
  [buyer.publicKey(), 25_000],
  [poor.publicKey(), 100],
  [stranger.publicKey(), 25_000],
]);
await apply(lender, "Harbor Lending", "lender");
await apply(buyer, "Maple Savings", "buyer");
await apply(poor, "Thin Wallet", "buyer");
await apply(spare, "Maple Savings, new wallet", "buyer");
for (const wallet of [lender, buyer, poor, spare]) await approve(wallet);
check("The admin approves members on Stellar", await chain.isApproved(lender.publicKey()));

// The worked example
const { id: loan, form } = await addLoan(lender);
check("The trustee's approval gives the lender 50,000 units", (await chain.owners((await loanById(db, loan))!.token!))[0].units === 50_000);
await refused("The same loan is refused the second time", () => prepareLoan(as(lender), form), /already on Loaf/);

await refused("The swap fails when the buyer has too little USDC", async () => straightToStellar(sale(loan, lender, poor, 20_000, 19_600), lender, poor), /enough USDC/);
await refused("A wallet the admin hasn't approved can't receive units", async () => straightToStellar(sale(loan, lender, stranger, 20_000, 19_600), lender, stranger), /approved/);
await refused("The lender can't sell below 10%", async () => straightToStellar(sale(loan, lender, buyer, 45_001, 100), lender, buyer), /10%/);

const before = { lender: await usdc(lender), buyer: await usdc(buyer), fee: await usdc(desks.TREASURY) };
const offer = await sell(loan, lender, buyer, 20_000, 19_600);
const after = { lender: await usdc(lender), buyer: await usdc(buyer), fee: await usdc(desks.TREASURY) };
check("The buyer pays $19,600", before.buyer - after.buyer === dollars(19_600), money(before.buyer - after.buyer));
check("The seller gets $19,404", after.lender - before.lender === dollars(19_404), money(after.lender - before.lender));
check("Loaf's fee is $196", after.fee - before.fee === dollars(196), money(after.fee - before.fee));
check("Both signatures and the fingerprint are kept", Boolean((await deal(as(buyer), offer))?.agreement?.tx));

const reference = await repay(loan, 4_500);
const [mine] = await owned(db, lender.publicKey());
const [theirs] = await owned(db, buyer.publicKey());
check("$4,500 splits into $2,700 and $1,800", mine.ready === dollars(2_700) && theirs.ready === dollars(1_800), `${money(mine.ready)} and ${money(theirs.ready)}`);
await refused("A bank reference can't be used twice", () => prepareRepayment(as(payer), loan, dollars(4_500), reference), /already used/);
const code = randomBytes(32).toString("hex");
await chain.send(await signed(payer, chain.prepare({ fn: "deposit", loanId: loan, amount: dollars(4_500), reference: code }, payer.publicKey())), payer.publicKey(), { fn: "deposit", loanId: loan, amount: dollars(4_500), reference: code });
await refused("Stellar refuses the second use too", () => chain.prepare({ fn: "deposit", loanId: loan, amount: dollars(4_500), reference: code }, payer.publicKey()), /already used/);
check("The buyer collects both shares, $3,600", (await collect(loan, buyer)) === dollars(3_600));

// Freezing
const freeze = { fn: "freeze", wallet: buyer.publicKey() } as const;
await finishSwitch(as(admin), loan, freeze, await signed(admin, prepareSwitch(as(admin), loan, freeze)));
await repay(loan, 4_500);
await refused("A frozen wallet can't collect", () => chain.prepare({ fn: "claim", loanId: loan, owner: buyer.publicKey() }, buyer.publicKey()), /frozen/);
// The lender has plenty of USDC, so only the freeze can stop this one.
await refused("A frozen wallet can't sell", async () => straightToStellar(sale(loan, buyer, lender, 1_000, 1), buyer, lender), /frozen/);
const unfreeze = { ...freeze, fn: "unfreeze" } as const;
await finishSwitch(as(admin), loan, unfreeze, await signed(admin, prepareSwitch(as(admin), loan, unfreeze)));

// A lost wallet
await startRecovery(as(admin), buyer.publicKey(), spare.publicKey());
const [recovery] = await openRecoveries(as(admin));
await refused("The admin can't move a lost wallet's units alone", () => prepareRecovery(as(admin), recovery.id, "units"), /trustee has to sign/);
await refused("Stellar says the same", () => chain.prepare({ fn: "recover", token: recovery.token, oldWallet: recovery.oldWallet, newWallet: recovery.newWallet }, admin.publicKey()), /on its own/);
for (const part of ["units", "money"] as const) {
  await trusteeSigned(as(trustee), recovery.id, part, signsAhead(trustee, await askTrustee(as(trustee), recovery.id, part)));
  await finishRecovery(as(admin), recovery.id, part, await signed(admin, prepareRecovery(as(admin), recovery.id, part)));
}
const [moved] = await owned(db, spare.publicKey());
check("With both signatures, 20,000 units and $1,800 move to the new wallet", moved.units === 20_000 && moved.ready === dollars(1_800), `${moved.units} units, ${money(moved.ready)}`);

for (let i = 0; i < 9; i++) await repay(loan, 4_500);
const rest = await collect(loan, spare);
check("After 12 repayments the buyer's side has collected $21,600", rest + dollars(3_600) === dollars(21_600), money(rest + dollars(3_600)));
check("The lender collects $32,400", (await collect(loan, lender)) === dollars(32_400));
check("The loan says Repaid", (await chain.loan(loan))?.status === "repaid");

// Late and default. The trustee can approve a loan that is already behind, so there is no need to wait.
const late = await addLoan(lender, { firstDue: daysFromNow(-7) });
check("A repayment more than 5 days late shows as Late", (await chain.loan(late.id))?.status === "late");
await sell(late.id, lender, buyer, 100, 1);
check("A late loan can still be sold", (await market(db)).length === 0 && (await owned(db, buyer.publicKey())).some((one) => one.units === 100));

const oldId = randomBytes(32).toString("hex");
const register: Call = { fn: "register_loan", lender: lender.publicKey(), loanId: oldId, file: randomBytes(32).toString("hex"), terms: { units: 1_000, repayment: dollars(100), rate: 1000, alreadyRepaid: 0, dueDates: [new Date(Math.floor(Date.now() / 1000) * 1000 - 91 * DAY)] } };
await chain.send(await signed(lender, chain.prepare(register, lender.publicKey())), lender.publicKey(), register);
const approval = { fn: "approve_loan", loanId: oldId } as const;
await chain.send(await signed(trustee, chain.prepare(approval, trustee.publicKey())), trustee.publicKey(), approval);
check("A repayment more than 90 days late shows as Default", (await chain.loan(oldId))?.status === "default");
await refused("A loan in default can't be sold", async () => straightToStellar(sale(oldId, lender, buyer, 100, 1), lender, buyer), /default/);

// Twenty owners
if (!process.argv.includes("--quick")) {
  console.log("Filling a loan with 20 owners. This takes a few minutes…");
  const crowd = await newWallets(20, 10);
  for (const [i, wallet] of crowd.entries()) await apply(wallet, `Buyer ${i + 1}`, "buyer");
  for (const wallet of crowd) await approve(wallet);
  const { id: busy } = await addLoan(lender);
  for (const wallet of crowd.slice(0, 19)) await sell(busy, lender, wallet, 100, 1);
  check("A loan can have 20 owners", (await chain.owners((await loanById(db, busy))!.token!)).length === 20);
  await refused("The 21st owner is refused", async () => straightToStellar(sale(busy, lender, crowd[19], 100, 1), lender, crowd[19]), /20 owners/);
}

console.log(failed ? `\n${failed} failed.` : "\nEverything passed.");
process.exit(failed ? 1 : 0);
