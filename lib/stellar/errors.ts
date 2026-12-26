import { Problem } from "@/lib/problem";

/** A problem from Stellar. */
export class ChainError extends Problem {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
  }
}

/** The numbers come from contracts/shared/src/lib.rs. */
const WORDS: Record<number, string> = {
  1: "This wallet isn’t approved yet.",
  2: "This loan is already on Loaf. The same loan can’t be added twice.",
  3: "This loan isn’t on Stellar.",
  4: "This loan is already approved.",
  5: "Stellar refused the loan’s numbers. Check the amounts and dates.",
  6: "Loaf’s contracts aren’t set up yet.",
  8: "That is more than this loan still owes.",
  20: "Loaf doesn’t allow that.",
  21: "This loan already has 20 owners, which is the most it can have.",
  22: "The lender must keep at least 10% of the loan.",
  23: "That wallet has no units of this loan.",
  24: "This wallet is frozen. Ask the admin.",
  40: "This loan isn’t for sale. It is in default or already repaid.",
  41: "The smallest sale is 100 units.",
  42: "The price must be above zero.",
  43: "You can’t buy your own units.",
  44: "The seller’s signature is more than 24 hours old. Ask them to sign again.",
  45: "This sale is already finished.",
  60: "That bank reference was already used.",
  61: "The amount must be above zero.",
  62: "There is nothing to collect right now.",
  // From Stellar's own USDC contract and OpenZeppelin's token
  10: "There isn’t enough USDC in the wallet.",
  13: "A wallet in this sale isn’t set up to hold USDC yet.",
  300: "The seller doesn’t have that many units any more.",
  302: "This wallet is frozen. Ask the admin.",
  1000: "The admin has paused sales of this loan.",
};

/** Turns "HostError: Error(Contract, #22)…" into a sentence. */
export function chainError(raw: string) {
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(raw)?.[1] ?? 0);
  if (WORDS[code]) return new ChainError(WORDS[code], code);
  console.error("Stellar refused a call.", raw.slice(0, 2_000));
  return new ChainError("Stellar didn’t accept this. Nothing moved. Try again.", code || undefined);
}
