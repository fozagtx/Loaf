import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPage } from "@/components/app/crumb-card";
import { gate } from "@/components/app/gate";
import { MineView } from "@/components/app/mine-view";
import { freshLoan } from "@/lib/market/loans";
import { owned } from "@/lib/market/repayments";
import { context, viewer } from "@/lib/session";

export const metadata: Metadata = { title: "My loans" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Mine />
    </Suspense>
  );
}

async function Mine() {
  const [me, asks] = await Promise.all([viewer(), context()]);
  const stop = gate(me, "My loans");
  if (stop || !asks) return stop;
  const before = (await owned(asks.db, asks.wallet)).filter(({ loan }) => loan.state === "approved");
  // Stellar decides what is ready to collect, so look again before showing it.
  await Promise.all(before.slice(0, 20).map(({ loan }) => freshLoan(asks, loan.id)));
  const loans = (await owned(asks.db, asks.wallet)).filter(({ loan }) => loan.state === "approved");
  return <MineView wallet={asks.wallet} loans={loans} />;
}
