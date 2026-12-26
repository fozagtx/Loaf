import "server-only";

import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";

import { DAY } from "./loan";
import { database } from "./db";
import { desksOf, memberOf, type Context, type Desk, type Member } from "./market/context";
import { Problem } from "./problem";
import { chainConfig, stellar } from "./stellar";
import { loginMessage, seal, signedBy, unseal } from "./stellar/sign-in";

const SESSION = "loaf-session";
const LOGIN = "loaf-login";
const LASTS = 30 * DAY;
const TIME_TO_LOG_IN = 10 * 60_000;

function secret(name: "SESSION_SECRET" | "LOAN_ID_SECRET") {
  const value = process.env[name];
  if (!value || value.length < 32) throw new Error(`Set ${name} to at least 32 random letters. See .env.example.`);
  return value;
}

const cookie = (until: Date) => ({ httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: until }) as const;

export const currentWallet = cache(async () => {
  // Nothing about a person is prepared ahead of time, neither in a build nor in a prefetch.
  await connection();
  const jar = await cookies();
  return unseal(secret("SESSION_SECRET"), "session", jar.get(SESSION)?.value);
});

/** The message the wallet has to sign. It works once, on this device, for ten minutes. */
export async function startLogin(wallet: string) {
  const message = loginMessage((await headers()).get("host") ?? "loaf", wallet);
  const until = new Date(Date.now() + TIME_TO_LOG_IN);
  (await cookies()).set(LOGIN, seal(secret("SESSION_SECRET"), "login", JSON.stringify([wallet, message]), until), cookie(until));
  return message;
}

export async function finishLogin(signature: string) {
  const jar = await cookies();
  const started = unseal(secret("SESSION_SECRET"), "login", jar.get(LOGIN)?.value);
  jar.delete(LOGIN);
  if (!started) throw new Problem("That took too long. Try again.");
  const [wallet, message] = JSON.parse(started) as [string, string];
  if (!signedBy(wallet, message, signature)) throw new Problem("That signature doesn’t match the wallet. Try again.");
  const until = new Date(Date.now() + LASTS);
  jar.set(SESSION, seal(secret("SESSION_SECRET"), "session", wallet, until), cookie(until));
}

export const logOut = async () => (await cookies()).delete(SESSION);

/** Everything the rules need about whoever is asking. Null when nobody is logged in. */
export const context = cache(async (): Promise<Context | null> => {
  const wallet = await currentWallet();
  if (!wallet) return null;
  const db = database();
  return { db, chain: stellar(), config: await chainConfig(db), wallet, secret: secret("LOAN_ID_SECRET"), now: () => new Date() };
});

export type Viewer = { wallet: string; member: Member | null; desks: Desk[] };

export const viewer = cache(async (): Promise<Viewer | null> => {
  const me = await context();
  return me && { wallet: me.wallet, member: await memberOf(me.db, me.wallet), desks: desksOf(me.config, me.wallet) };
});
