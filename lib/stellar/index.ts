import "server-only";

import type { Db } from "@/lib/db";

import { liveChain } from "./live";
import type { Chain, ChainConfig } from "./types";

let chain: Chain | undefined;

export class NoContracts extends Error {}

function setting(name: string, value: string | undefined) {
  if (!value) throw new NoContracts(`Set ${name}. See .env.example.`);
  return value;
}

export function stellar(): Chain {
  return (chain ??= liveChain({
    rpcUrl: setting("NEXT_PUBLIC_STELLAR_RPC_URL", process.env.NEXT_PUBLIC_STELLAR_RPC_URL),
    passphrase: setting("NEXT_PUBLIC_STELLAR_PASSPHRASE", process.env.NEXT_PUBLIC_STELLAR_PASSPHRASE),
    usdc: setting("NEXT_PUBLIC_USDC_CONTRACT_ID", process.env.NEXT_PUBLIC_USDC_CONTRACT_ID),
    registry: setting("NEXT_PUBLIC_REGISTRY_CONTRACT_ID", process.env.NEXT_PUBLIC_REGISTRY_CONTRACT_ID),
    swap: setting("NEXT_PUBLIC_SWAP_CONTRACT_ID", process.env.NEXT_PUBLIC_SWAP_CONTRACT_ID),
    splitter: setting("NEXT_PUBLIC_SPLITTER_CONTRACT_ID", process.env.NEXT_PUBLIC_SPLITTER_CONTRACT_ID),
  }));
}

/** Who the admin, trustee and payment company are. The contract never changes them, so they are asked for once. */
export async function chainConfig(db: Db): Promise<ChainConfig> {
  const registry = setting("NEXT_PUBLIC_REGISTRY_CONTRACT_ID", process.env.NEXT_PUBLIC_REGISTRY_CONTRACT_ID);
  const [saved] = await db.query<{ facts: ChainConfig }>("select facts from contract_facts where registry = $1", [registry]);
  if (saved) return saved.facts;
  const facts = await stellar().config();
  await db.query("insert into contract_facts (registry, facts) values ($1, $2) on conflict do nothing", [registry, JSON.stringify(facts)]);
  return facts;
}
