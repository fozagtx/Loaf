import { beforeEach, describe, expect, it } from "vitest";

import { DAY } from "@/lib/loan";
import { openFile, saveFile } from "@/lib/market/files";
import { list, listingById, listingsOf, market, postWish, unlist } from "@/lib/market/listings";
import { finishApproval, finishLoan, finishRefusal, loanById, loanId, prepareApproval, prepareLoan, prepareRefusal, saveChecks, type LoanForm } from "@/lib/market/loans";
import { finishMember, join, members, prepareMember, refuseMember } from "@/lib/market/members";
import { answerOffer, askBuyer, askSeller, buyerSigned, deal, makeOffer, offerById, offersOf, sellerSigned } from "@/lib/market/offers";
import { turnOf } from "@/lib/turn";
import { finishClaim, finishRepayment, owned, prepareClaim, prepareRepayment, repaymentsDue } from "@/lib/market/repayments";
import { askTrustee, finishRecovery, finishSwitch, openRecoveries, prepareRecovery, prepareSwitch, startRecovery, trusteeSigned } from "@/lib/market/safety";
import { dollars } from "@/lib/money";

import { PDF, pretendMarket, wallet } from "./pretend";

let m: Awaited<ReturnType<typeof pretendMarket>>;
beforeEach(async () => {
  m = await pretendMarket();
});

async function member(role: "lender" | "buyer", name: string, usdc = 0) {
  const who = wallet();
  await saveFile(m.as(who), "business", "papers.pdf", PDF);
  await join(m.as(who), { name, role });
  await finishMember(m.as(m.admin), who, true, await prepareMember(m.as(m.admin), who, true));
  m.chain.state.usdc[who] = dollars(usdc);
  return who;
}

const shopStock = { type: "Shop stock", securedBy: "The stock in the shop", units: 50_000, rate: 1450, repayment: dollars(4_500), every: "month", firstDue: "2027-02-01", repayments: 12, alreadyRepaid: 0, borrowerId: "AB 123", loanNumber: "L-1" } as const;

async function form(lender: string, change: Partial<LoanForm> = {}): Promise<LoanForm> {
  const { id } = await saveFile(m.as(lender), "loan", "agreement.pdf", PDF);
  return { ...shopStock, file: id, ...change };
}

async function register(lender: string, change?: Partial<LoanForm>) {
  const { id, toSign } = await prepareLoan(m.as(lender), await form(lender, change));
  await finishLoan(m.as(lender), id, toSign!);
  return id;
}

async function approve(id: string) {
  await saveChecks(m.as(m.trustee), id, ["papers", "borrower", "numbers"]);
  await finishApproval(m.as(m.trustee), id, await prepareApproval(m.as(m.trustee), id));
  return id;
}

async function sign(offer: string, seller: string, buyer: string) {
  await sellerSigned(m.as(seller), offer, `${seller} signed ${await askSeller(m.as(seller), offer)}`);
  await buyerSigned(m.as(buyer), offer, await askBuyer(m.as(buyer), offer));
}

async function repay(id: string, reference: string, amount = dollars(4_500)) {
  m.chain.state.usdc[m.paymentCompany] = (m.chain.state.usdc[m.paymentCompany] ?? 0n) + amount;
  await finishRepayment(m.as(m.paymentCompany), id, amount, reference, await prepareRepayment(m.as(m.paymentCompany), id, amount, reference));
}

const collect = async (who: string, id: string) => finishClaim(m.as(who), id, await prepareClaim(m.as(who), id));

/** The worked example, up to the finished sale. */
async function sold() {
  const lender = await member("lender", "Corner Lending");
  const buyer = await member("buyer", "Northside Fund", 25_000);
  const id = await approve(await register(lender));
  const listing = await list(m.as(lender), id, 20_000, dollars(19_600));
  const offer = await makeOffer(m.as(buyer), listing, 20_000);
  await answerOffer(m.as(lender), offer, "accept");
  await sign(offer, lender, buyer);
  return { lender, buyer, id, listing, offer };
}

describe("the worked example", () => {
  it("runs from the sale to the last repayment", async () => {
    const { lender, buyer, id, listing, offer } = await sold();
    const { usdc } = m.chain.state;
    expect(usdc[lender]).toBe(dollars(19_404));
    expect(usdc[m.treasury]).toBe(dollars(196));
    expect(usdc[buyer]).toBe(dollars(5_400));
    expect((await listingById(m.db, listing))!.status).toBe("sold");

    const done = (await deal(m.as(buyer), offer))!;
    expect(done.offer.status).toBe("done");
    expect(done.agreement!.tx).toMatch(/^tx/);
    expect(done.agreement!.text).toContain("Corner Lending, who made the loan, chases missed payments");
    expect(done.agreement!.text).toContain("20,000 units of a loan of $50,000");
    expect(m.chain.state.sales[done.agreement!.fingerprint].units).toBe(20_000);

    await repay(id, "BANK-1");
    const [mine] = await owned(m.db, buyer);
    expect([mine.units, mine.ready]).toEqual([20_000, dollars(1_800)]);
    expect((await owned(m.db, lender))[0].ready).toBe(dollars(2_700));
    expect(await collect(buyer, id)).toBe(dollars(1_800));

    for (let i = 2; i <= 12; i++) {
      m.clock.now = new Date(m.clock.now.getTime() + 30 * DAY);
      await repay(id, `BANK-${i}`);
      await collect(buyer, id);
    }
    expect((await owned(m.db, buyer))[0].collected).toBe(dollars(21_600));
    expect((await loanById(m.db, id))!.status).toBe("repaid");
    expect(await repaymentsDue(m.as(m.paymentCompany))).toEqual([]);
  });
});

describe("joining", () => {
  it("needs papers and the admin's yes", async () => {
    const who = wallet();
    await expect(join(m.as(who), { name: "New", role: "buyer" })).rejects.toThrow("Add your registration document first.");
    const file = await saveFile(m.as(who), "business", "../papers<1>.pdf", PDF);
    expect(file.name).toBe("..papers1.pdf");
    await join(m.as(who), { name: "New", role: "buyer" });
    await expect(postWish(m.as(who), { mostAmount: 50_000, leastRate: null, type: null, every: null, mostMonths: null })).rejects.toThrow("still checking");
    await expect(members(m.as(who))).rejects.toThrow("Your wallet can’t do this.");
    await expect(prepareMember(m.as(who), who, true)).rejects.toThrow("Your wallet can’t do this.");
    await refuseMember(m.as(m.admin), who, "The document is out of date.");
    expect((await members(m.as(m.admin)))[0]).toMatchObject({ status: "refused", reason: "The document is out of date.", files: [{ id: file.id }] });
    await join(m.as(who), { name: "New", role: "buyer" });
    expect((await members(m.as(m.admin)))[0].status).toBe("waiting");
  });

  it("takes only PDFs, and opens them only for the right people", async () => {
    const lender = await member("lender", "Lender");
    await expect(saveFile(m.as(lender), "business", "photo.png", new TextEncoder().encode("PNG"))).rejects.toThrow("isn’t a PDF");
    await expect(saveFile(m.as(lender), "business", "big.pdf", new Uint8Array(4 * 1024 * 1024 + 1))).rejects.toThrow("over 4 MB");
    const loan = await saveFile(m.as(lender), "loan", "a.pdf", PDF);
    const business = await saveFile(m.as(lender), "business", "b.pdf", PDF);
    for (const who of [lender, m.trustee, m.admin]) expect(await openFile(m.as(who), loan.id)).not.toBeNull();
    for (const who of [wallet(), m.paymentCompany]) expect(await openFile(m.as(who), loan.id)).toBeNull();
    expect(await openFile(m.as(m.trustee), business.id)).toBeNull();
  });
});

describe("adding a loan", () => {
  it("refuses the same loan twice, however its numbers are typed", async () => {
    const [one, two] = [await member("lender", "One"), await member("lender", "Two")];
    await register(one);
    await expect(prepareLoan(m.as(two), await form(two, { borrowerId: "ab-123", loanNumber: "l 1" }))).rejects.toThrow("already on Loaf");
    expect(loanId("s", "AB12", "3")).not.toBe(loanId("s", "AB1", "23"));
  });

  it("carries on when the page closed right after signing", async () => {
    const lender = await member("lender", "Lender");
    const same = await form(lender);
    const { id, toSign } = await prepareLoan(m.as(lender), same);
    m.chain.state.loans[id] = (JSON.parse(toSign!), { lender, file: (await loanById(m.db, id))!.fingerprint, token: null, received: 0n, status: "active", terms: { units: 50_000, repayment: dollars(4_500), rate: 1450, alreadyRepaid: 0, dueDates: (await import("@/lib/loan")).dueDates(shopStock) } });
    expect(await prepareLoan(m.as(lender), same)).toEqual({ id, toSign: null });
    expect((await loanById(m.db, id))!.state).toBe("checking");
  });

  it("waits for all three checks, and stops when the numbers were changed", async () => {
    const lender = await member("lender", "Lender");
    const id = await register(lender);
    await saveChecks(m.as(m.trustee), id, ["papers"]);
    await expect(prepareApproval(m.as(m.trustee), id)).rejects.toThrow("all three checks");
    await expect(prepareApproval(m.as(lender), id)).rejects.toThrow("can’t do this");
    await saveChecks(m.as(m.trustee), id, ["papers", "borrower", "numbers"]);
    await m.db.query("update loans set rate = 900 where id = $1", [id]);
    await expect(prepareApproval(m.as(m.trustee), id)).rejects.toThrow("don’t match");
  });

  it("can be sent again after a refusal", async () => {
    const lender = await member("lender", "Lender");
    const id = await register(lender);
    await finishRefusal(m.as(m.trustee), id, "Page 2 is missing.", await prepareRefusal(m.as(m.trustee), id));
    expect(await loanById(m.db, id)).toMatchObject({ state: "refused", reason: "Page 2 is missing." });
    expect(await register(lender)).toBe(id);
    expect((await loanById(m.db, id))!.state).toBe("checking");
  });
});

describe("listing", () => {
  it("keeps 10% with the lender and 100 units as the smallest sale", async () => {
    const lender = await member("lender", "Lender");
    const id = await register(lender);
    await expect(list(m.as(lender), id, 20_000, dollars(1))).rejects.toThrow("hasn’t approved");
    await approve(id);
    await expect(list(m.as(lender), id, 45_001, dollars(1))).rejects.toThrow("up to 45,000 units");
    await expect(list(m.as(lender), id, 99, dollars(1))).rejects.toThrow("smallest sale is 100");
    await list(m.as(lender), id, 45_000, dollars(44_000));
    await list(m.as(lender), id, 20_000, dollars(19_600));
    expect((await listingsOf(m.db, id)).map((l) => l.units)).toEqual([20_000]);
    await expect(list(m.as(wallet()), id, 100, dollars(1))).rejects.toThrow("Join Loaf first");
  });

  it("shows a buyer's matches first", async () => {
    const [lender, buyer] = [await member("lender", "Lender"), await member("buyer", "Buyer")];
    const small = await approve(await register(lender, { units: 24_000, loanNumber: "2" }));
    const big = await approve(await register(lender));
    await list(m.as(lender), small, 1_000, dollars(900));
    await list(m.as(lender), big, 1_000, dollars(900));
    await postWish(m.as(buyer), { mostAmount: 25_000, leastRate: null, type: null, every: "month", mostMonths: null });
    expect((await market(m.db, buyer)).map((l) => [l.loan.id, l.matched])).toEqual([
      [small, true],
      [big, false],
    ]);
    expect((await market(m.db)).map((l) => l.loan.id)).toEqual([big, small]);
  });

  it("lets any owner sell what they hold", async () => {
    const { buyer, id } = await sold();
    const next = await member("buyer", "Next", 25_000);
    await expect(list(m.as(buyer), id, 20_001, dollars(1))).rejects.toThrow("You have 20,000 units");
    const offer = await makeOffer(m.as(next), await list(m.as(buyer), id, 20_000, dollars(20_000)), 20_000);
    await answerOffer(m.as(buyer), offer, "accept");
    await sign(offer, buyer, next);
    expect((await owned(m.db, next))[0].units).toBe(20_000);
  });
});

describe("offers", () => {
  let lender: string, buyer: string, listing: string;
  beforeEach(async () => {
    lender = await member("lender", "Lender");
    buyer = await member("buyer", "Buyer", 25_000);
    listing = await list(m.as(lender), await approve(await register(lender)), 20_000, dollars(19_600));
  });

  it("go back and forth until someone says yes", async () => {
    const id = await makeOffer(m.as(buyer), listing, 10_000, dollars(9_000));
    await expect(answerOffer(m.as(buyer), id, "accept")).rejects.toThrow("other side’s turn");
    await answerOffer(m.as(lender), id, "counter", dollars(9_500));
    expect(turnOf((await offerById(m.as(buyer), id))!)).toBe("buyer");
    await answerOffer(m.as(buyer), id, "counter", dollars(9_300));
    await answerOffer(m.as(lender), id, "accept");
    expect(await offerById(m.as(lender), id)).toMatchObject({ status: "accepted", price: dollars(9_300), units: 10_000 });
    await sign(id, lender, buyer);
    expect(await listingById(m.db, listing)).toMatchObject({ units: 10_000, price: dollars(9_800), status: "open" });
  });

  it("end after 72 hours without an answer", async () => {
    const id = await makeOffer(m.as(buyer), listing, 10_000);
    m.clock.now = new Date(m.clock.now.getTime() + 3 * DAY + 1);
    expect((await offersOf(m.as(buyer)))[0].status).toBe("expired");
    await expect(answerOffer(m.as(lender), id, "accept")).rejects.toThrow("has ended");
  });

  it("can't promise the same units to two buyers", async () => {
    const other = await member("buyer", "Other", 25_000);
    const [one, two] = [await makeOffer(m.as(buyer), listing, 15_000), await makeOffer(m.as(other), listing, 15_000)];
    await answerOffer(m.as(lender), one, "accept");
    await expect(answerOffer(m.as(lender), two, "accept")).rejects.toThrow("Only 5,000 units are for sale.");
  });

  it("stay private and need an approved wallet", async () => {
    const id = await makeOffer(m.as(buyer), listing, 100);
    const stranger = await member("buyer", "Stranger");
    expect(await offerById(m.as(stranger), id)).toBeNull();
    await expect(answerOffer(m.as(stranger), id, "accept")).rejects.toThrow("don’t have this offer");
    await expect(makeOffer(m.as(wallet()), listing, 100)).rejects.toThrow("Join Loaf first");
    await expect(makeOffer(m.as(lender), listing, 100)).rejects.toThrow("your own units");
    await expect(makeOffer(m.as(buyer), listing, 100)).rejects.toThrow("already have an offer");
    await unlist(m.as(lender), listing);
    expect((await offerById(m.as(buyer), id))!.status).toBe("refused");
  });

  it("need the seller's signature first, and enough USDC", async () => {
    const id = await makeOffer(m.as(buyer), listing, 20_000);
    await answerOffer(m.as(lender), id, "accept");
    await expect(askBuyer(m.as(buyer), id)).rejects.toThrow("seller has to sign first");
    await expect(askSeller(m.as(buyer), id)).rejects.toThrow("isn’t waiting for your signature");
    await sellerSigned(m.as(lender), id, `${lender} signed ${await askSeller(m.as(lender), id)}`);
    m.chain.state.usdc[buyer] = dollars(12_000);
    await expect(askBuyer(m.as(buyer), id)).rejects.toThrow("You need 19,600 USDC and your wallet has 12,000.");
    m.clock.now = new Date(m.clock.now.getTime() + DAY);
    await expect(askBuyer(m.as(buyer), id)).rejects.toThrow("seller has to sign first");
  });

  it("notice a sale that finished while the page was closed", async () => {
    const id = await makeOffer(m.as(buyer), listing, 20_000);
    await answerOffer(m.as(lender), id, "accept");
    await sellerSigned(m.as(lender), id, `${lender} signed ${await askSeller(m.as(lender), id)}`);
    const signed = await askBuyer(m.as(buyer), id);
    const { fingerprint, signBy } = (await deal(m.as(buyer), id))!.agreement!;
    const { listing: on, units, price } = (await offerById(m.as(buyer), id))!;
    await m.chain.send(signed, buyer, { fn: "settle", sale: { loanId: on.loan.id, seller: lender, buyer, units, price, agreement: fingerprint, signBy: signBy! } });
    expect((await deal(m.as(buyer), id))!.offer.status).toBe("done");
    expect((await owned(m.db, buyer))[0].units).toBe(20_000);
  });
});

describe("repayments", () => {
  it("refuse a bank reference that was used before, however it is typed", async () => {
    const { id } = await sold();
    await repay(id, "Bank 77");
    await expect(prepareRepayment(m.as(m.paymentCompany), id, dollars(4_500), "BANK77")).rejects.toThrow("already used");
    await expect(prepareRepayment(m.as(m.paymentCompany), id, dollars(54_000), "BANK78")).rejects.toThrow("only has $49,500 left");
    await expect(prepareRepayment(m.as(m.admin), id, dollars(1), "BANK79")).rejects.toThrow("can’t do this");
  });

  it("stop sales when a loan is 90 days late", async () => {
    const lender = await member("lender", "Lender");
    const id = await approve(await register(lender, { firstDue: "2026-10-15" }));
    m.clock.now = new Date("2027-02-20T00:00:00Z");
    await m.db.query("update loans set first_due = '2020-01-01' where id = $1", [id]);
    await expect(list(m.as(lender), id, 100, dollars(1))).rejects.toThrow("more than 90 days late");
  });
});

describe("safety", () => {
  const flip = async (id: string, change: Parameters<typeof prepareSwitch>[2]) => finishSwitch(m.as(m.admin), id, change, await prepareSwitch(m.as(m.admin), id, change));

  it("stops a frozen wallet from selling or collecting", async () => {
    const { buyer, id } = await sold();
    await repay(id, "BANK-1");
    await flip(id, { fn: "freeze", wallet: buyer });
    await expect(list(m.as(buyer), id, 1_000, dollars(900))).rejects.toThrow("frozen");
    await expect(prepareClaim(m.as(buyer), id)).rejects.toThrow("frozen");
    await flip(id, { fn: "unfreeze", wallet: buyer });
    expect(await collect(buyer, id)).toBe(dollars(1_800));
  });

  it("pauses a loan's sales", async () => {
    const { lender, id } = await sold();
    await flip(id, { fn: "pause" });
    await expect(list(m.as(lender), id, 1_000, dollars(900))).rejects.toThrow("paused");
    expect(await market(m.db)).toEqual([]);
  });

  it("moves a lost wallet only when the admin and the trustee both sign", async () => {
    const { buyer, id } = await sold();
    await repay(id, "BANK-1");
    const fresh = await member("buyer", "Northside Fund");
    await startRecovery(m.as(m.admin), buyer, fresh);
    const [{ id: recovery }] = await openRecoveries(m.as(m.trustee));
    await expect(prepareRecovery(m.as(m.admin), recovery, "units")).rejects.toThrow("trustee has to sign first");
    await expect(askTrustee(m.as(m.admin), recovery, "units")).rejects.toThrow("can’t do this");
    for (const part of ["units", "money"] as const) {
      await trusteeSigned(m.as(m.trustee), recovery, part, `${m.trustee} signed ${await askTrustee(m.as(m.trustee), recovery, part)}`);
      await finishRecovery(m.as(m.admin), recovery, part, await prepareRecovery(m.as(m.admin), recovery, part));
    }
    expect(await openRecoveries(m.as(m.admin))).toEqual([]);
    expect(await collect(fresh, id)).toBe(dollars(1_800));
    expect((await owned(m.db, fresh))[0].units).toBe(20_000);
  });
});
