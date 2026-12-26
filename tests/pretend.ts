import { PGlite } from "@electric-sql/pglite";
import { Keypair } from "@stellar/stellar-sdk";

import type { Db } from "@/lib/db";
import type { Context } from "@/lib/market/context";
import { SCHEMA } from "@/lib/schema";
import { mostForSale, STATUSES } from "@/lib/loan";
import { chainError } from "@/lib/stellar/errors";
import type { Call, Chain, ChainConfig, ChainLoan, Owner, Sale } from "@/lib/stellar/types";

let kept: PGlite | undefined;

/** A real Postgres that lives in memory. Starting one is slow, so each test file keeps its own and empties it. */
export async function pretendDb(): Promise<Db> {
  if (!kept) await (kept = new PGlite()).exec(SCHEMA);
  const pg = kept;
  await pg.exec("truncate members, files, loans, owners, listings, requests, offers, agreements, repayments, claims, recoveries, contract_facts");
  const over = (q: Pick<PGlite, "query">): Db => ({
    query: async <T>(sql: string, values?: unknown[]) => (await q.query(sql, values)).rows as T[],
    transaction: (job) => (q === pg ? pg.transaction((tx) => job(over(tx as unknown as PGlite))) : job(over(q))),
  });
  return over(pg);
}

export const wallet = () => Keypair.random().publicKey();

type State = { members: string[]; loans: Record<string, ChainLoan>; owners: Record<string, Owner[]>; ready: Record<string, bigint>; usdc: Record<string, bigint>; sales: Record<string, Sale>; used: string[]; frozen: string[]; paused: string[] };

const pack = (value: unknown) => JSON.stringify(value, (_, v) => (typeof v === "bigint" ? { big: String(v) } : v));

/** Does what the contracts do, so the app's own rules can be tested without a network. The contracts have their own tests in Rust. */
export function pretendChain(now: () => Date): Chain & { state: State; people: ChainConfig } {
  const people: ChainConfig = { admin: wallet(), trustee: wallet(), paymentCompany: wallet(), treasury: wallet(), usdc: "USDC" };
  let state: State = { members: [], loans: {}, owners: {}, ready: {}, usdc: {}, sales: {}, used: [], frozen: [], paused: [] };
  const fail = (code: number) => {
    throw chainError(`HostError: Error(Contract, #${code})`);
  };

  const statusNow = (loan: ChainLoan) => {
    const due = loan.terms.dueDates[Number(loan.received / loan.terms.repayment)];
    const days = due ? (now().getTime() - due.getTime()) / 86_400_000 : 0;
    return !due ? STATUSES[3] : days > 90 ? STATUSES[2] : days > 5 ? STATUSES[1] : STATUSES[0];
  };
  const pay = (from: string, to: string, amount: bigint) => {
    if ((state.usdc[from] ?? 0n) < amount) fail(10);
    state.usdc[from] -= amount;
    state.usdc[to] = (state.usdc[to] ?? 0n) + amount;
  };
  const move = (token: string, from: string, to: string, units: number) => {
    const owners = state.owners[token];
    owners.find((o) => o.wallet === from)!.units -= units;
    const there = owners.find((o) => o.wallet === to);
    if (there) there.units += units;
    else owners.push({ wallet: to, units });
    state.owners[token] = owners.filter((o) => o.units > 0);
    if (state.owners[token].length > 20) fail(21);
  };

  function run(call: Call): unknown {
    switch (call.fn) {
      case "approve_member":
        return void state.members.push(call.wallet);
      case "remove_member":
        return void (state.members = state.members.filter((m) => m !== call.wallet));
      case "register_loan":
        if (!state.members.includes(call.lender)) fail(1);
        if (state.loans[call.loanId]) fail(2);
        return void (state.loans[call.loanId] = { lender: call.lender, terms: call.terms, file: call.file, token: null, received: 0n, status: "active" });
      case "approve_loan": {
        const loan = state.loans[call.loanId];
        loan.token = `TOKEN-${call.loanId}`;
        return void (state.owners[loan.token] = [{ wallet: loan.lender, units: loan.terms.units }]);
      }
      case "refuse_loan":
        return void delete state.loans[call.loanId];
      case "update_status":
        return;
      case "settle": {
        const { loanId, seller, buyer, units, price, agreement } = call.sale;
        const loan = state.loans[loanId];
        const token = loan.token!;
        if (state.sales[agreement]) fail(45);
        if (["default", "repaid"].includes(statusNow(loan))) fail(40);
        if (state.paused.includes(token)) fail(1000);
        if ([seller, buyer].some((w) => state.frozen.includes(token + w))) fail(302);
        if (!state.members.includes(buyer)) fail(1);
        pay(buyer, seller, price - price / 100n);
        pay(buyer, people.treasury, price / 100n);
        const mine = state.owners[token].find((o) => o.wallet === seller)?.units ?? 0;
        if (mine < units) fail(300);
        if (seller === loan.lender && mine - units < loan.terms.units - mostForSale(loan.terms.units)) fail(22);
        move(token, seller, buyer, units);
        return void (state.sales[agreement] = call.sale);
      }
      case "deposit": {
        const loan = state.loans[call.loanId];
        if (state.used.includes(call.reference)) fail(60);
        state.used.push(call.reference);
        pay(people.paymentCompany, "SPLITTER", call.amount);
        loan.received += call.amount;
        if (loan.received > loan.terms.repayment * BigInt(loan.terms.dueDates.length)) fail(8);
        for (const owner of state.owners[loan.token!]) {
          const key = call.loanId + owner.wallet;
          state.ready[key] = (state.ready[key] ?? 0n) + (call.amount * BigInt(owner.units)) / BigInt(loan.terms.units);
        }
        return;
      }
      case "claim": {
        const key = call.loanId + call.owner;
        const amount = state.ready[key] ?? 0n;
        if (!amount) fail(62);
        if (state.frozen.includes(state.loans[call.loanId].token + call.owner)) fail(24);
        state.ready[key] = 0n;
        pay("SPLITTER", call.owner, amount);
        return amount;
      }
      case "freeze":
        return void state.frozen.push(call.token + call.wallet);
      case "unfreeze":
        return void (state.frozen = state.frozen.filter((f) => f !== call.token + call.wallet));
      case "pause":
        return void state.paused.push(call.token);
      case "unpause":
        return void (state.paused = state.paused.filter((t) => t !== call.token));
      case "recover":
        return move(call.token, call.oldWallet, call.newWallet, state.owners[call.token].find((o) => o.wallet === call.oldWallet)?.units ?? fail(23)!);
      case "move_balance": {
        const [from, to] = [call.loanId + call.oldWallet, call.loanId + call.newWallet];
        state.ready[to] = (state.ready[to] ?? 0n) + (state.ready[from] ?? 0n);
        return void (state.ready[from] = 0n);
      }
    }
  }

  const other = (call: Call) => (call.fn === "settle" ? call.sale.seller : call.fn === "recover" || call.fn === "move_balance" ? people.trustee : null);
  let sent = 0;

  return {
    people,
    get state() {
      return state;
    },
    config: async () => people,
    isApproved: async (w) => state.members.includes(w),
    loan: async (id) => (state.loans[id] ? { ...state.loans[id], status: statusNow(state.loans[id]) } : null),
    owners: async (token) => structuredClone(state.owners[token] ?? []),
    isFrozen: async (token, w) => state.frozen.includes(token + w),
    isPaused: async (token) => state.paused.includes(token),
    toCollect: async (id, w) => state.ready[id + w] ?? 0n,
    sale: async (agreement) => state.sales[agreement] ?? null,
    usdc: async (w) => state.usdc[w] ?? null,
    setUp: async () => null,
    async prepare(call, signer, first) {
      if (other(call) && first !== pack({ call, by: other(call) })) fail(0);
      const before = structuredClone(state);
      try {
        run(call);
      } finally {
        state = before;
      }
      return pack({ call, signer });
    },
    ask: async (call, signer) => ({ entry: pack({ call, by: signer }), toSign: pack({ call, by: signer }) }),
    async answer(entry, signature, signer) {
      if (signature !== `${signer} signed ${entry}`) throw chainError("wrong");
      return entry;
    },
    async send(signed, signer, call) {
      if (call === "setUp") return { hash: "none", value: null };
      if (signed !== pack({ call, signer })) throw new Error("A different call was signed.");
      const before = structuredClone(state);
      try {
        return { hash: `tx${++sent}`, value: run(structuredClone(call)) ?? null };
      } catch (error) {
        state = before;
        throw error;
      }
    },
  };
}

/** A marketplace with an admin, a trustee, a payment company, and whoever joins. */
export async function pretendMarket(start = new Date("2027-01-10T12:00:00Z")) {
  const clock = { now: start };
  const now = () => clock.now;
  const db = await pretendDb();
  const chain = pretendChain(now);
  const as = (who: string): Context => ({ db, chain, config: chain.people, wallet: who, secret: "a secret for tests", now });
  return { clock, db, chain, as, ...chain.people };
}

export const PDF = new TextEncoder().encode("%PDF-1.4 pretend");
