import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { Keypair, StrKey } from "@stellar/stellar-sdk";

/** Signed notes that only this server can write. They are kept in cookies, so logging in needs no table. */
export function seal(secret: string, purpose: string, value: string, until: Date) {
  const body = Buffer.from(JSON.stringify([purpose, value, until.getTime()])).toString("base64url");
  return `${body}.${stamp(secret, body)}`;
}

export function unseal(secret: string, purpose: string, sealed: string | undefined, now = new Date()): string | null {
  const [body, mark, extra] = (sealed ?? "").split(".");
  if (!body || !mark || extra !== undefined) return null;
  const [given, right] = [Buffer.from(mark), Buffer.from(stamp(secret, body))];
  if (given.length !== right.length || !timingSafeEqual(given, right)) return null;
  const [why, value, until] = JSON.parse(Buffer.from(body, "base64url").toString()) as [string, string, number];
  return why === purpose && until > now.getTime() ? value : null;
}

const stamp = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("base64url");

export const isWallet = (text: string) => StrKey.isValidEd25519PublicKey(text);

/** What the wallet shows before someone logs in. */
export const loginMessage = (host: string, wallet: string, now = new Date()) =>
  `Log in to Loaf at ${host}.\n\nThis proves the wallet is yours. It doesn't move any money.\n\nWallet: ${wallet}\nTime: ${now.toISOString()}\nCode: ${randomBytes(16).toString("hex")}`;

/** Wallets send signatures back as base64 or as hex. */
export function signedBy(wallet: string, message: string, signature: string) {
  const bytes = /^[0-9a-f]{128}$/i.test(signature) ? Buffer.from(signature, "hex") : Buffer.from(signature, "base64");
  if (bytes.length !== 64 || !isWallet(wallet)) return false;
  try {
    return Keypair.fromPublicKey(wallet).verifyMessage(message, Uint8Array.from(bytes));
  } catch {
    return false;
  }
}
