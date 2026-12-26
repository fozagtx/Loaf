import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";

import { SCHEMA } from "./schema";

export type Row = Record<string, unknown>;

export interface Db {
  query<T = Row>(sql: string, values?: unknown[]): Promise<T[]>;
  /** Runs the job so that either all of it is saved or none of it. */
  transaction<T>(job: (db: Db) => Promise<T>): Promise<T>;
}

let db: Db | undefined;

export class NoDatabase extends Error {}

/** Loaf's Postgres. The tables are made the first time they are needed. */
export function database(): Db {
  if (db) return db;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new NoDatabase("Set DATABASE_URL to a Postgres address. See .env.example.");
  const pool = new Pool({ connectionString, max: 5, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 8_000 });
  // A connection that drops while idle is replaced on the next query.
  pool.on("error", (error) => console.error("A database connection closed.", error.message));
  attachDatabasePool(pool);

  let ready: Promise<unknown> | undefined;
  const tables = () => (ready ??= pool.query(SCHEMA).catch((error) => {
    ready = undefined;
    throw error;
  }));

  return (db = {
    async query<T>(sql: string, values?: unknown[]) {
      await tables();
      return (await pool.query(sql, values)).rows as T[];
    },
    async transaction(job) {
      await tables();
      const client = await pool.connect();
      const inside: Db = {
        query: async <T>(sql: string, values?: unknown[]) => (await client.query(sql, values)).rows as T[],
        transaction: (next) => next(inside),
      };
      let broken = false;
      try {
        await client.query("begin");
        const result = await job(inside);
        await client.query("commit");
        return result;
      } catch (error) {
        await client.query("rollback").catch(() => (broken = true));
        throw error;
      } finally {
        client.release(broken);
      }
    },
  });
}
