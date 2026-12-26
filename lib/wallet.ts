"use client";

import type { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import type { Networks } from "@creit.tech/stellar-wallets-kit/types";

const network = process.env.NEXT_PUBLIC_STELLAR_PASSPHRASE as Networks;

let kit: Promise<typeof StellarWalletsKit> | undefined;

/** The wallet code is big, so it loads when someone first presses a wallet button. Every wallet here can sign the login message. */
function wallets() {
  return (kit ??= (async () => {
    const [{ StellarWalletsKit }, ...modules] = await Promise.all([
      import("@creit.tech/stellar-wallets-kit/sdk"),
      import("@creit.tech/stellar-wallets-kit/modules/varial").then((m) => new m.VarialModule()),
      import("@creit.tech/stellar-wallets-kit/modules/xbull").then((m) => new m.xBullModule()),
      import("@creit.tech/stellar-wallets-kit/modules/lobstr").then((m) => new m.LobstrModule()),
      import("@creit.tech/stellar-wallets-kit/modules/hana").then((m) => new m.HanaModule()),
      import("@creit.tech/stellar-wallets-kit/modules/klever").then((m) => new m.KleverModule()),
      import("@creit.tech/stellar-wallets-kit/modules/onekey").then((m) => new m.OneKeyModule()),
      import("@creit.tech/stellar-wallets-kit/modules/bitget").then((m) => new m.BitgetModule()),
      import("@creit.tech/stellar-wallets-kit/modules/ghostsig").then((m) => new m.GhostsigModule()),
    ]);
    StellarWalletsKit.init({ modules, network });
    return StellarWalletsKit;
  })());
}

/** A problem the person can fix in their wallet. */
export class WalletProblem extends Error {}

function explain(error: unknown): WalletProblem {
  if (error instanceof WalletProblem) return error;
  const { message = "", code } = (error ?? {}) as { message?: string; code?: number };
  if (/does not support/i.test(message)) return new WalletProblem("This wallet can buy, but it can’t sign a sale yet. Connect with Varial, Hana or Klever to sell.");
  if (code === -4 || /reject|declin|denied|cancel|closed/i.test(message)) return new WalletProblem("You closed your wallet without signing. Nothing happened.");
  console.error(error);
  return new WalletProblem("Your wallet didn’t answer. Check that it’s unlocked and on the test network, then try again.");
}

/** Lets the person pick a wallet, and gives back its address. */
export async function chooseWallet(): Promise<string> {
  try {
    const { address } = await (await wallets()).authModal();
    return address;
  } catch (error) {
    throw explain(error);
  }
}

/** Makes sure the wallet on this device is the one that is logged in. */
async function ready(address: string) {
  const kit = await wallets();
  const now = await kit.getAddress().catch(() => null);
  const chosen = now?.address ?? (await kit.authModal()).address;
  if (chosen !== address) throw new WalletProblem("Your wallet is on a different account from the one you’re logged in with. Switch back, or log out first.");
  return kit;
}

const using = async <T>(address: string, job: (kit: typeof StellarWalletsKit) => Promise<T>) => {
  try {
    return await job(await ready(address));
  } catch (error) {
    throw explain(error);
  }
};

const options = (address: string) => ({ address, networkPassphrase: network });

export const signMessage = (message: string, address: string) => using(address, async (kit) => (await kit.signMessage(message, options(address))).signedMessage);
export const signTransaction = (xdr: string, address: string) => using(address, async (kit) => (await kit.signTransaction(xdr, options(address))).signedTxXdr);
export const signAhead = (entry: string, address: string) => using(address, async (kit) => (await kit.signAuthEntry(entry, options(address))).signedAuthEntry);

export const forgetWallet = async () => (await wallets()).disconnect().catch(() => undefined);
