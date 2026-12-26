import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPage } from "@/components/app/crumb-card";
import { gate } from "@/components/app/gate";
import { OffersView } from "@/components/app/offers-view";
import { offersOf } from "@/lib/market/offers";
import { context, viewer } from "@/lib/session";

export const metadata: Metadata = { title: "Offers" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Offers />
    </Suspense>
  );
}

async function Offers() {
  const [me, asks] = await Promise.all([viewer(), context()]);
  const stop = gate(me, "Offers");
  if (stop || !asks) return stop;
  return <OffersView wallet={asks.wallet} offers={await offersOf(asks)} />;
}
