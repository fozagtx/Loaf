import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPage } from "@/components/app/crumb-card";
import { deskGate } from "@/components/app/gate";
import { AdminView } from "@/components/app/admin-view";
import { members } from "@/lib/market/members";
import { loansAndOwners, openRecoveries } from "@/lib/market/safety";
import { context, viewer } from "@/lib/session";

export const metadata: Metadata = { title: "Admin desk" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Desk />
    </Suspense>
  );
}

async function Desk() {
  const [me, asks] = await Promise.all([viewer(), context()]);
  const stop = deskGate(me, "admin", "Admin desk");
  if (stop || !asks) return stop;
  const [people, loans, recoveries] = await Promise.all([members(asks), loansAndOwners(asks), openRecoveries(asks)]);
  return <AdminView wallet={asks.wallet} people={people} loans={loans} recoveries={recoveries} />;
}
