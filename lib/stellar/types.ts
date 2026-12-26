import type { Status } from "@/lib/loan";

export type ChainConfig = { admin: string; trustee: string; paymentCompany: string; treasury: string; usdc: string };

export type Terms = { units: number; repayment: bigint; dueDates: Date[]; rate: number; alreadyRepaid: number };

export type ChainLoan = { lender: string; terms: Terms; file: string; token: string | null; received: bigint; status: Status };

export type Sale = { loanId: string; seller: string; buyer: string; units: number; price: bigint; agreement: string; signBy: Date };

export type Owner = { wallet: string; units: number };

/** Every contract call the app makes that needs a signature. IDs and fingerprints are 64 hex letters. */
export type Call =
  | { fn: "approve_member" | "remove_member"; wallet: string }
  | { fn: "register_loan"; lender: string; loanId: string; terms: Terms; file: string }
  | { fn: "approve_loan" | "refuse_loan" | "update_status"; loanId: string }
  | { fn: "settle"; sale: Sale }
  | { fn: "deposit"; loanId: string; amount: bigint; reference: string }
  | { fn: "claim"; loanId: string; owner: string }
  | { fn: "freeze" | "unfreeze"; token: string; wallet: string }
  | { fn: "pause" | "unpause"; token: string; caller: string }
  | { fn: "recover"; token: string; oldWallet: string; newWallet: string }
  | { fn: "move_balance"; loanId: string; oldWallet: string; newWallet: string };

/** The calls that two people sign. The first signature is made ahead of time and kept until the second person sends it. */
export type SharedCall = Extract<Call, { fn: "settle" | "recover" | "move_balance" }>;

/** What the first of two people signs. `entry` is kept, `toSign` goes to their wallet. */
export type Ask = { entry: string; toSign: string };

export type Sent = { hash: string; value: unknown };

/** What Loaf needs from Stellar. Tests use a pretend one. */
export interface Chain {
  config(): Promise<ChainConfig>;
  isApproved(wallet: string): Promise<boolean>;
  loan(loanId: string): Promise<ChainLoan | null>;
  owners(token: string): Promise<Owner[]>;
  isFrozen(token: string, wallet: string): Promise<boolean>;
  isPaused(token: string): Promise<boolean>;
  toCollect(loanId: string, wallet: string): Promise<bigint>;
  sale(agreement: string): Promise<Sale | null>;
  /** Null when the wallet hasn't been set up to hold USDC. */
  usdc(wallet: string): Promise<bigint | null>;
  /** A transaction for `signer`'s wallet to sign. Throws a ChainError when Stellar would refuse it. */
  prepare(call: Call, signer: string, firstSignature?: string): Promise<string>;
  /** Asks one of two people to sign ahead of time. It stops working after 24 hours. */
  ask(call: SharedCall, signer: string): Promise<Ask>;
  /** Checks the wallet's signature and puts it with the entry it belongs to. */
  answer(entry: string, signature: string, signer: string): Promise<string>;
  /** Gives a brand new wallet the test network’s free XLM, and a transaction that lets it hold USDC. Null when it is ready. */
  setUp(wallet: string): Promise<string | null>;
  /** Sends a signed transaction and waits until Stellar has it. It must be exactly the call that was prepared, or the one from `setUp`. */
  send(signed: string, signer: string, call: Call | "setUp"): Promise<Sent>;
}
