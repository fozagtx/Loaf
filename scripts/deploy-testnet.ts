/**
 * Puts Loaf's contracts on Stellar's test network, with its own test USDC, and
 * writes the settings the app needs to .env.local.
 *
 *   npm run contracts:build && npm run deploy:testnet
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { Address, hash, nativeToScVal, Operation, scValToNative, xdr } from "@stellar/stellar-sdk";

import { deskWallets, fund, giveUsdc, PASSPHRASE, RPC_URL, submit, usdcOf } from "./testnet";

const wallets = deskWallets();
const { ADMIN: admin, TRUSTEE: trustee, PAYMENT_COMPANY: paymentCompany, TREASURY: treasury, USDC_ISSUER: issuer } = wallets;
const wasm = (name: string) => Uint8Array.from(readFileSync(`contracts/target/wasm32v1-none/release/${name}.wasm`));
const address = (id: string) => Address.fromString(id).toScVal();

console.log("Asking for free test XLM…");
await Promise.all(Object.values(wallets).map((wallet) => fund(wallet.publicKey())));

console.log("Making the test USDC…");
const asset = usdcOf(issuer);
await Promise.all([treasury, paymentCompany].map((wallet) => submit(wallet, Operation.changeTrust({ asset }))));
await giveUsdc(issuer, [[paymentCompany.publicKey(), 1_000_000]]);
const usdc = asset.contractId(PASSPHRASE);
// It already exists when this script runs a second time with the same wallets.
await submit(issuer, Operation.createStellarAssetContract({ asset })).catch((error) => {
  if (!/ExistingValue|already exists/i.test(String(error))) throw error;
});

async function upload(name: string) {
  const code = wasm(name);
  await submit(admin, Operation.uploadContractWasm({ wasm: code }));
  return hash(code);
}
async function create(name: string, ...constructorArgs: xdr.ScVal[]) {
  const wasmHash = await upload(name);
  const created = await submit(admin, Operation.createCustomContract({ address: Address.fromString(admin.publicKey()), wasmHash, salt: Uint8Array.from(randomBytes(32)), constructorArgs }));
  const id = scValToNative(created!) as string;
  console.log(`  ${name}: ${id}`);
  return id;
}

console.log("Putting the contracts on Stellar…");
const tokenCode = await upload("loan_token");
const config = { admin, payment_company: paymentCompany, treasury, trustee, usdc: null };
const registry = await create(
  "loan_registry",
  // Keys in alphabetical order, the way Soroban wants them.
  xdr.ScVal.scvMap(Object.entries(config).map(([key, wallet]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val: address(wallet?.publicKey() ?? usdc) }))),
  nativeToScVal(tokenCode),
);
const swap = await create("swap", address(registry));
const splitter = await create("splitter", address(registry));
await submit(admin, Operation.invokeContractFunction({ contract: registry, function: "set_contracts", args: [address(swap), address(splitter)] }));

// Only the lines this script owns change. Anything else in the file stays.
const before = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
const secret = (name: string) => new RegExp(`^${name}=(.+)$`, "m").exec(before)?.[1] ?? randomBytes(32).toString("hex");
const settings: Record<string, string> = {
  SESSION_SECRET: secret("SESSION_SECRET"),
  LOAN_ID_SECRET: secret("LOAN_ID_SECRET"),
  NEXT_PUBLIC_STELLAR_RPC_URL: RPC_URL,
  NEXT_PUBLIC_STELLAR_PASSPHRASE: `"${PASSPHRASE}"`,
  NEXT_PUBLIC_USDC_CONTRACT_ID: usdc,
  NEXT_PUBLIC_REGISTRY_CONTRACT_ID: registry,
  NEXT_PUBLIC_SWAP_CONTRACT_ID: swap,
  NEXT_PUBLIC_SPLITTER_CONTRACT_ID: splitter,
  TEST_USDC_ISSUER_SECRET: issuer.secret(),
};
const kept = before.split("\n").filter((line) => line.trim() && !(line.split("=")[0] in settings));
writeFileSync(".env.local", `${[...kept, ...Object.entries(settings).map(([key, value]) => `${key}=${value}`)].join("\n")}\n`, { mode: 0o600 });

console.log(`
Done. The settings are in .env.local. Add DATABASE_URL there too.
The desks' wallets are in .env.wallets. Import them into a wallet app to use the desks.`);
process.exit(0);
