import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { Asset, BASE_FEE, hash, Keypair, Networks, Operation, rpc, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";

/** What the scripts share. They only ever talk to Stellar's test network. */
export const RPC_URL = process.env.NEXT_PUBLIC_STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
export const PASSPHRASE = Networks.TESTNET;
export const server = new rpc.Server(RPC_URL);

export const WALLETS = ["ADMIN", "TRUSTEE", "PAYMENT_COMPANY", "TREASURY", "USDC_ISSUER"] as const;
export type WalletName = (typeof WALLETS)[number];

const FILE = ".env.wallets";

/** The desks' test wallets. Made once, then kept in .env.wallets, which git ignores. */
export function deskWallets(): Record<WalletName, Keypair> {
  const saved = existsSync(FILE) ? Object.fromEntries(readFileSync(FILE, "utf8").split("\n").map((line) => line.split("="))) : {};
  const wallets = Object.fromEntries(WALLETS.map((name) => [name, saved[`${name}_SECRET`] ? Keypair.fromSecret(saved[`${name}_SECRET`]) : Keypair.random()])) as Record<WalletName, Keypair>;
  writeFileSync(FILE, `# Test network only. Never use these wallets for real money.\n${WALLETS.map((name) => `${name}_SECRET=${wallets[name].secret()}`).join("\n")}\n`, { mode: 0o600 });
  return wallets;
}

export async function fund(wallet: string) {
  try {
    await server.getAccount(wallet);
  } catch {
    await server.fundAddress(wallet);
  }
}

/** Builds, signs and sends a transaction, then gives back what it returned. */
export async function submit(signer: Keypair, ...operations: xdr.Operation[]) {
  const builder = new TransactionBuilder(await server.getAccount(signer.publicKey()), { fee: String(Number(BASE_FEE) * 1000), networkPassphrase: PASSPHRASE }).setTimeout(120);
  for (const operation of operations) builder.addOperation(operation);
  let tx = builder.build();
  if (["invokeHostFunction"].includes(tx.operations[0].type)) tx = await server.prepareTransaction(tx);
  tx.sign(signer);
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`Stellar refused a transaction: ${JSON.stringify(sent.errorResult)}`);
  const result = await server.pollTransaction(sent.hash, { attempts: 40 });
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`Transaction ${sent.hash} ended as ${result.status}`);
  return result.returnValue;
}

export const usdcOf = (issuer: Keypair) => new Asset("USDC", issuer.publicKey());

export const giveUsdc = (issuer: Keypair, payments: [wallet: string, amount: number][]) =>
  submit(issuer, ...payments.map(([destination, amount]) => Operation.payment({ destination, asset: usdcOf(issuer), amount: String(amount) })));

/** What a wallet app does when it is asked to sign. */
export const signsTransaction = (wallet: Keypair, xdrText: string) => {
  const tx = TransactionBuilder.fromXdr(xdrText, PASSPHRASE);
  tx.sign(wallet);
  return tx.toXdr();
};
export const signsAhead = (wallet: Keypair, entry: string) => Buffer.from(wallet.sign(hash(Uint8Array.from(Buffer.from(entry, "base64"))))).toString("base64");
