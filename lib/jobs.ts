import { z } from "zod";

import { LOAN_TYPES, MOST_REPAYMENTS } from "./loan";

const wallet = z.string().regex(/^G[A-Z2-7]{55}$/);
const loan = z.string().regex(/^[0-9a-f]{64}$/);
const id = z.uuid();
const part = z.enum(["units", "money"]);
const every = z.enum(["month", "fortnight", "week"]);
export const text = (most: number) => z.string().trim().min(1).max(most);
export const amount = z.bigint().positive().max(10n ** 18n);

export const loanForm = z
  .object({
    type: z.enum(LOAN_TYPES),
    securedBy: text(120),
    units: z.int().min(1_000).max(10_000_000),
    rate: z.int().min(0).max(10_000),
    repayment: amount,
    every,
    firstDue: z.iso.date(),
    repayments: z.int().min(1).max(MOST_REPAYMENTS),
    alreadyRepaid: z.int().min(0),
    file: id,
    borrowerId: text(60),
    loanNumber: text(60),
  })
  .refine((form) => form.alreadyRepaid < form.repayments);

/** Everything that needs a wallet. The server prepares it, the wallet signs it, and the server sends it. */
export const job = z.discriminatedUnion("do", [
  z.object({ do: z.literal("setUp") }),
  z.object({ do: z.literal("member"), wallet, approve: z.boolean() }),
  z.object({ do: z.literal("addLoan"), form: loanForm }),
  z.object({ do: z.literal("approveLoan"), loan }),
  z.object({ do: z.literal("refuseLoan"), loan, reason: text(500) }),
  z.object({ do: z.literal("sell"), offer: id }),
  z.object({ do: z.literal("buy"), offer: id }),
  z.object({ do: z.literal("repay"), loan, amount, reference: text(60) }),
  z.object({ do: z.literal("collect"), loan }),
  z.object({ do: z.literal("switch"), loan, change: z.union([z.object({ fn: z.enum(["pause", "unpause"]) }), z.object({ fn: z.enum(["freeze", "unfreeze"]), wallet })]) }),
  z.object({ do: z.literal("agreeRecovery"), recovery: id, part }),
  z.object({ do: z.literal("recover"), recovery: id, part }),
]);
export type Job = z.infer<typeof job>;

export const wish = z.object({
  mostAmount: z.int().positive().max(10_000_000).nullable(),
  leastRate: z.int().min(0).max(10_000).nullable(),
  type: z.enum(LOAN_TYPES).nullable(),
  every: every.nullable(),
  mostMonths: z.int().positive().max(1_000).nullable(),
});

export const joinForm = z.object({ name: text(80), role: z.enum(["lender", "buyer"]) });
export const ids = { wallet, loan, id };
export const units = z.int().positive().max(10_000_000);
export const answer = z.enum(["accept", "refuse", "counter", "withdraw"]);
export const checks = z.array(z.enum(["papers", "borrower", "numbers"])).max(3);
