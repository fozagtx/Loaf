import type { Db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import type { Chain, ChainConfig } from "@/lib/stellar/types";

/** Everything a rule needs to know about who is asking. */
export type Context = { db: Db; chain: Chain; config: ChainConfig; wallet: string; secret: string; now: () => Date };

export type Desk = "admin" | "trustee" | "paymentCompany";

export type Member = { wallet: string; name: string; role: "lender" | "buyer"; status: "waiting" | "approved" | "refused" | "removed"; reason: string | null };

export const desksOf = (config: ChainConfig, wallet: string) => (["admin", "trustee", "paymentCompany"] as const).filter((desk) => config[desk] === wallet);

export function requireDesk({ config, wallet }: Context, desk: Desk) {
  if (config[desk] !== wallet) throw new Problem("Your wallet can’t do this.");
}

export async function memberOf(db: Db, wallet: string): Promise<Member | null> {
  const [member] = await db.query<Member>("select wallet, name, role, status, reason from members where wallet = $1", [wallet]);
  return member ?? null;
}

export async function requireApproved({ db, wallet }: Context): Promise<Member> {
  const member = await memberOf(db, wallet);
  if (member?.status !== "approved") throw new Problem(member?.status === "waiting" ? "The admin is still checking your business. You can do this once you’re approved." : "Join Loaf first, then you can do this.");
  return member;
}
