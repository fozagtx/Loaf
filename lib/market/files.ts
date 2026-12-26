import { createHash } from "node:crypto";

import type { Db } from "@/lib/db";
import { Problem } from "@/lib/problem";

import { requireApproved, type Context } from "./context";

export const MOST_BYTES = 4 * 1024 * 1024;
const MOST_FILES = { business: 10, loan: 200 };

export type FileKind = keyof typeof MOST_FILES;
export type FileInfo = { id: string; name: string };

export const fingerprintOf = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");

export async function saveFile(context: Context, kind: FileKind, name: string, bytes: Uint8Array): Promise<FileInfo> {
  const { db, wallet } = context;
  if (kind === "loan" && (await requireApproved(context)).role !== "lender") throw new Problem("Only lenders can add loan papers.");
  if (bytes.length > MOST_BYTES) throw new Problem("That file is over 4 MB. Save a smaller PDF and try again.");
  if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") throw new Problem("That file isn’t a PDF. Save it as a PDF and try again.");
  const [{ files }] = await db.query<{ files: number }>("select count(*)::int as files from files where owner = $1 and kind = $2", [wallet, kind]);
  if (files >= MOST_FILES[kind]) throw new Problem("You’ve uploaded as many files as Loaf can keep for you.");
  const clean = name.replaceAll(/[^\p{L}\p{N} ._()-]/gu, "").trim().slice(0, 100) || "document.pdf";
  const [file] = await db.query<FileInfo>("insert into files (owner, kind, name, bytes, fingerprint) values ($1, $2, $3, $4, $5) returning id, name", [wallet, kind, clean, Buffer.from(bytes), fingerprintOf(bytes)]);
  return file;
}

/** Loan papers open for their lender, the trustee and the admin. Business papers open for their owner and the admin. */
export async function openFile({ db, config, wallet }: Context, id: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  const [file] = await db.query<{ owner: string; kind: FileKind; name: string; bytes: Uint8Array }>("select owner, kind, name, bytes from files where id = $1", [id]);
  if (!file) return null;
  const allowed = [file.owner, config.admin, ...(file.kind === "loan" ? [config.trustee] : [])];
  return allowed.includes(wallet) ? { name: file.name, bytes: file.bytes } : null;
}

export const businessFiles = (db: Db, wallet: string) => db.query<FileInfo>("select id, name from files where owner = $1 and kind = 'business' order by created_at", [wallet]);
