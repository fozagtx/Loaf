import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LoadingPage } from "@/components/app/crumb-card";
import { gate } from "@/components/app/gate";
import { SellView } from "@/components/app/sell-view";
import { ids } from "@/lib/jobs";
import { canList, holding, listingsOf, openWishes, matches } from "@/lib/market/listings";
import { freshLoan } from "@/lib/market/loans";
import { context, viewer } from "@/lib/session";

export const metadata: Metadata = { title: "Sell my units" };

export default function Page(props: PageProps<"/sell/[id]">) {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Sell {...props} />
    </Suspense>
  );
}

async function Sell({ params }: PageProps<"/sell/[id]">) {
  const [{ id }, me, asks] = await Promise.all([params, viewer(), context()]);
  const stop = gate(me, "Sell my units");
  if (stop || !asks) return stop;
  const loan = ids.loan.safeParse(id).success ? await freshLoan(asks, id) : null;
  if (loan?.state !== "approved") notFound();
  const [mine, listings, wishes] = await Promise.all([holding(asks.db, id, asks.wallet), listingsOf(asks.db, id), openWishes(asks.db, asks.wallet)]);
  return (
    <SellView
      loan={loan}
      units={mine.units}
      most={canList(loan, asks.wallet, mine.units)}
      frozen={mine.frozen}
      current={listings.find((one) => one.seller === asks.wallet) ?? null}
      wanted={wishes.filter((wish) => matches(loan, wish)).length}
      lender={loan.lender === asks.wallet}
    />
  );
}
