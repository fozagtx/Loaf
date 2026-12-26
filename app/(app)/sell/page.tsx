import type { Metadata } from "next";
import { Suspense } from "react";

import { AddLoan } from "@/components/app/add-loan";
import { LoadingPage } from "@/components/app/crumb-card";
import { gate } from "@/components/app/gate";
import { owned } from "@/lib/market/repayments";
import { context, viewer } from "@/lib/session";

export const metadata: Metadata = { title: "Sell a loan" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Sell />
    </Suspense>
  );
}

async function Sell() {
  const [me, asks] = await Promise.all([viewer(), context()]);
  const stop = gate(me, "Sell a loan");
  if (stop || !asks) return stop;
  const loans = await owned(asks.db, asks.wallet);
  return <AddLoan wallet={asks.wallet} lender={me!.member!.role === "lender"} loans={loans} />;
}
