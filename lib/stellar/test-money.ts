import "server-only";

import { Asset, Keypair, Networks, Operation, rpc, TransactionBuilder } from "@stellar/stellar-sdk";

import { Problem } from "@/lib/problem";

const AMOUNT = "25000";

/** True when this server can hand out practice USDC. */
export const hasTestMoney = () => Boolean(process.env.TEST_USDC_ISSUER_SECRET) && process.env.NEXT_PUBLIC_STELLAR_PASSPHRASE === Networks.TESTNET;

/** Sends practice USDC from the test token's own issuer. It refuses to run on the real network. */
export async function sendTestMoney(wallet: string) {
  if (!hasTestMoney()) throw new Problem("This server can’t give out practice money.");
  const issuer = Keypair.fromSecret(process.env.TEST_USDC_ISSUER_SECRET!);
  const server = new rpc.Server(process.env.NEXT_PUBLIC_STELLAR_RPC_URL!);
  const tx = new TransactionBuilder(await server.getAccount(issuer.publicKey()), { fee: "100000", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: wallet, asset: new Asset("USDC", issuer.publicKey()), amount: AMOUNT }))
    .setTimeout(60)
    .build();
  tx.sign(issuer);
  const { hash } = await server.sendTransaction(tx);
  const result = await server.pollTransaction(hash, { attempts: 20 });
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Problem("The practice money didn’t arrive. Try again.");
}
