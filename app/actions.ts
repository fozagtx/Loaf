"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

import type { Check } from "@/lib/checks";
import * as shape from "@/lib/jobs";
import { NoDatabase } from "@/lib/db";
import * as listings from "@/lib/market/listings";
import * as loans from "@/lib/market/loans";
import * as members from "@/lib/market/members";
import * as offers from "@/lib/market/offers";
import * as repayments from "@/lib/market/repayments";
import * as safety from "@/lib/market/safety";
import type { Context } from "@/lib/market/context";
import { Problem } from "@/lib/problem";
import * as session from "@/lib/session";
import { NoContracts, stellar } from "@/lib/stellar";
import { isWallet } from "@/lib/stellar/sign-in";
import { sendTestMoney } from "@/lib/stellar/test-money";

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; problem: string };

/** Turns anything that goes wrong into one sentence. The details stay in the server's log. */
async function safely<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof Problem) return { ok: false, problem: error.message };
    if (error instanceof z.ZodError) return { ok: false, problem: "Something in the form isn’t right. Check it and try again." };
    console.error(error);
    if (error instanceof NoDatabase || error instanceof NoContracts) return { ok: false, problem: "Loaf isn’t fully set up on this server yet." };
    return { ok: false, problem: "Something went wrong on our side. Reload the page to see where things stand, then try again." };
  }
}

async function me(): Promise<Context> {
  const context = await session.context();
  if (!context) throw new Problem("Log in with your wallet first.");
  return context;
}

/** For changes that need no signature. The page shows the new state afterwards. */
const change = <T>(work: (context: Context) => Promise<T>) =>
  safely(async () => {
    const value = await work(await me());
    refresh();
    return value;
  });

// Logging in

export const startLogin = async (wallet: string) =>
  safely(async () => {
    if (!isWallet(wallet)) throw new Problem("Loaf works with normal Stellar accounts, which start with G. Choose another wallet.");
    return session.startLogin(wallet);
  });

export const finishLogin = async (signature: string) =>
  safely(async () => {
    await session.finishLogin(z.string().max(500).parse(signature));
    refresh();
  });

export const logOut = async () =>
  safely(async () => {
    await session.logOut();
    refresh();
  });

// Signing

export type ToSign = { how: "transaction" | "ahead"; toSign: string } | { how: "nothing" };

/** Checks the rules and works out what the wallet has to sign. */
export const prepare = async (input: shape.Job): Promise<Result<ToSign>> =>
  safely(async () => {
    const job = shape.job.parse(input);
    const context = await me();
    const send = (toSign: string) => ({ how: "transaction", toSign }) as const;
    const ahead = (toSign: string) => ({ how: "ahead", toSign }) as const;
    switch (job.do) {
      case "setUp": {
        const toSign = await context.chain.setUp(context.wallet);
        return toSign ? send(toSign) : { how: "nothing" };
      }
      case "member":
        return send(await members.prepareMember(context, job.wallet, job.approve));
      case "addLoan": {
        const { toSign } = await loans.prepareLoan(context, job.form);
        return toSign ? send(toSign) : { how: "nothing" };
      }
      case "approveLoan":
        return send(await loans.prepareApproval(context, job.loan));
      case "refuseLoan":
        return send(await loans.prepareRefusal(context, job.loan));
      case "sell":
        return ahead(await offers.askSeller(context, job.offer));
      case "buy":
        return send(await offers.askBuyer(context, job.offer));
      case "repay":
        return send(await repayments.prepareRepayment(context, job.loan, job.amount, job.reference));
      case "collect":
        return send(await repayments.prepareClaim(context, job.loan));
      case "switch":
        return send(await safety.prepareSwitch(context, job.loan, job.change));
      case "agreeRecovery":
        return ahead(await safety.askTrustee(context, job.recovery, job.part));
      case "recover":
        return send(await safety.prepareRecovery(context, job.recovery, job.part));
    }
  });

/** Sends what the wallet signed, then saves what Stellar says happened. */
export const finish = async (input: shape.Job, signature: string): Promise<Result> =>
  safely(async () => {
    const job = shape.job.parse(input);
    const signed = z.string().min(1).max(200_000).parse(signature);
    const context = await me();
    switch (job.do) {
      case "setUp":
        await context.chain.send(signed, context.wallet, "setUp");
        break;
      case "member":
        await members.finishMember(context, job.wallet, job.approve, signed);
        break;
      case "addLoan":
        await loans.finishLoan(context, loans.loanId(context.secret, job.form.borrowerId, job.form.loanNumber), signed);
        break;
      case "approveLoan":
        await loans.finishApproval(context, job.loan, signed);
        break;
      case "refuseLoan":
        await loans.finishRefusal(context, job.loan, job.reason, signed);
        break;
      case "sell":
        await offers.sellerSigned(context, job.offer, signed);
        break;
      case "buy":
        await offers.buyerSigned(context, job.offer, signed);
        break;
      case "repay":
        await repayments.finishRepayment(context, job.loan, job.amount, job.reference, signed);
        break;
      case "collect":
        await repayments.finishClaim(context, job.loan, signed);
        break;
      case "switch":
        await safety.finishSwitch(context, job.loan, job.change, signed);
        break;
      case "agreeRecovery":
        await safety.trusteeSigned(context, job.recovery, job.part, signed);
        break;
      case "recover":
        await safety.finishRecovery(context, job.recovery, job.part, signed);
        break;
    }
    refresh();
    return undefined;
  });

// Everything else

export const join = async (form: z.input<typeof shape.joinForm>) => change((context) => members.join(context, shape.joinForm.parse(form)));

export const refuseMember = async (wallet: string, reason: string) => change((context) => members.refuseMember(context, shape.ids.wallet.parse(wallet), shape.text(500).parse(reason)));

export const saveChecks = async (loan: string, checks: Check[]) => change((context) => loans.saveChecks(context, shape.ids.loan.parse(loan), shape.checks.parse(checks)));

export const list = async (loan: string, units: number, price: bigint) => change((context) => listings.list(context, shape.ids.loan.parse(loan), shape.units.parse(units), shape.amount.parse(price)));

export const unlist = async (listing: string) => change((context) => listings.unlist(context, shape.ids.id.parse(listing)));

export const makeOffer = async (listing: string, units: number, price?: bigint) =>
  change((context) => offers.makeOffer(context, shape.ids.id.parse(listing), shape.units.parse(units), shape.amount.optional().parse(price)));

export const answerOffer = async (offer: string, answer: offers.Answer, price?: bigint) =>
  change((context) => offers.answerOffer(context, shape.ids.id.parse(offer), shape.answer.parse(answer), shape.amount.optional().parse(price)));

export const postWish = async (wish: z.input<typeof shape.wish>) => change((context) => listings.postWish(context, shape.wish.parse(wish)));

export const closeWish = async (id: string) => change(async (context) => void (await listings.closeWish(context, shape.ids.id.parse(id))));

export const startRecovery = async (oldWallet: string, newWallet: string) => change((context) => safety.startRecovery(context, shape.ids.wallet.parse(oldWallet), shape.ids.wallet.parse(newWallet)));

export const cancelRecovery = async (id: string) => change((context) => safety.cancelRecovery(context, shape.ids.id.parse(id)));

/** The wallet's USDC, for the account sheet. */
export const balance = async () => safely(async () => stellar().usdc((await me()).wallet));

/** Practice money, on the test network only. */
export const getTestMoney = async () =>
  change(async ({ chain, wallet }) => {
    const now = await chain.usdc(wallet);
    if (now === null) throw new Problem("Set up your wallet first.");
    if (now >= 1_000n * 10_000_000n) throw new Problem("You still have practice money left.");
    await sendTestMoney(wallet);
  });
