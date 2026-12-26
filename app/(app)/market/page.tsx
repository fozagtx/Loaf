import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingPage } from "@/components/app/crumb-card";
import { MarketView } from "@/components/app/market-view";
import { database } from "@/lib/db";
import { market, openWishes, wishesOf } from "@/lib/market/listings";
import { viewer } from "@/lib/session";

export const metadata: Metadata = { title: "Loans for sale" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Market />
    </Suspense>
  );
}

async function Market() {
  await connection();
  const db = database();
  const me = await viewer();
  const approved = me?.member?.status === "approved";
  const [listings, mine, others] = await Promise.all([market(db, me?.wallet), approved ? wishesOf(db, me.wallet) : [], approved ? openWishes(db, me.wallet) : []]);
  return <MarketView listings={listings} mine={mine} others={others} member={approved} loggedIn={Boolean(me)} />;
}
