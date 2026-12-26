import { Problem } from "@/lib/problem";

import { memberOf, requireDesk, type Context, type Member } from "./context";
import { businessFiles, type FileInfo } from "./files";

export async function join({ db, wallet }: Context, { name, role }: Pick<Member, "name" | "role">) {
  const before = await memberOf(db, wallet);
  if (before?.status === "approved") throw new Problem("You’re already a member.");
  if (before?.status === "removed") throw new Problem("The admin removed this wallet from Loaf.");
  if (!(await businessFiles(db, wallet)).length) throw new Problem("Add your registration document first.");
  await db.query(
    `insert into members (wallet, name, role, status) values ($1, $2, $3, 'waiting')
     on conflict (wallet) do update set name = excluded.name, role = excluded.role, status = 'waiting', reason = null, decided_at = null`,
    [wallet, name, role],
  );
}

export type Applicant = Member & { files: FileInfo[]; created_at: Date };

export async function members(context: Context): Promise<Applicant[]> {
  requireDesk(context, "admin");
  return context.db.query<Applicant>(
    `select m.wallet, m.name, m.role, m.status, m.reason, m.created_at,
       coalesce((select json_agg(json_build_object('id', f.id, 'name', f.name) order by f.created_at) from files f where f.owner = m.wallet and f.kind = 'business'), '[]') as files
     from members m order by m.status = 'waiting' desc, m.created_at desc limit 200`,
  );
}

const callFor = (wallet: string, approve: boolean) => ({ fn: approve ? "approve_member" : "remove_member", wallet }) as const;

export async function prepareMember(context: Context, wallet: string, approve: boolean) {
  requireDesk(context, "admin");
  if (!(await memberOf(context.db, wallet))) throw new Problem("That business hasn’t joined yet.");
  return context.chain.prepare(callFor(wallet, approve), context.wallet);
}

/** The marketplace trusts Stellar's answer, not the button that was pressed. */
export async function finishMember(context: Context, wallet: string, approve: boolean, signed: string) {
  requireDesk(context, "admin");
  await context.chain.send(signed, context.wallet, callFor(wallet, approve));
  const status = (await context.chain.isApproved(wallet)) ? "approved" : "removed";
  await context.db.query("update members set status = $2, reason = null, decided_at = now() where wallet = $1", [wallet, status]);
  if (status === "removed") await context.db.query("update listings set status = 'closed' where seller = $1 and status = 'open'", [wallet]);
}

export async function refuseMember(context: Context, wallet: string, reason: string) {
  requireDesk(context, "admin");
  const changed = await context.db.query("update members set status = 'refused', reason = $2, decided_at = now() where wallet = $1 and status = 'waiting' returning wallet", [wallet, reason]);
  if (!changed.length) throw new Problem("Someone already answered this business.");
}
