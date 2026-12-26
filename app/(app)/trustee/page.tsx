import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPage } from "@/components/app/crumb-card";
import { deskGate } from "@/components/app/gate";
import { TrusteeView } from "@/components/app/trustee-view";
import { waitingLoans } from "@/lib/market/loans";
import { openRecoveries } from "@/lib/market/safety";
import { context, viewer } from "@/lib/session";

export const metadata: Metadata = { title: "Trustee desk" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Desk />
    </Suspense>
  );
}

async function Desk() {
  const [me, asks] = await Promise.all([viewer(), context()]);
  const stop = deskGate(me, "trustee", "Trustee desk");
  if (stop || !asks) return stop;
  const [loans, recoveries] = await Promise.all([waitingLoans(asks), openRecoveries(asks)]);
  return <TrusteeView wallet={asks.wallet} loans={loans} recoveries={recoveries} />;
}
