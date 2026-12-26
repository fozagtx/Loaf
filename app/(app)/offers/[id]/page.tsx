import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LoadingPage } from "@/components/app/crumb-card";
import { gate } from "@/components/app/gate";
import { SwapView } from "@/components/app/swap-view";
import { ids } from "@/lib/jobs";
import { deal } from "@/lib/market/offers";
import { context, viewer } from "@/lib/session";

export const metadata: Metadata = { title: "Sign and swap" };

export default function Page(props: PageProps<"/offers/[id]">) {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Swap {...props} />
    </Suspense>
  );
}

async function Swap({ params }: PageProps<"/offers/[id]">) {
  const [{ id }, me, asks] = await Promise.all([params, viewer(), context()]);
  const stop = gate(me, "Sign and swap");
  if (stop || !asks) return stop;
  const found = ids.id.safeParse(id).success ? await deal(asks, id) : null;
  if (!found?.agreement) notFound();
  return <SwapView wallet={asks.wallet} offer={found.offer} agreement={found.agreement} />;
}
