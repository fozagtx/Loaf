import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPage } from "@/components/app/crumb-card";
import { deskGate } from "@/components/app/gate";
import { PaymentView } from "@/components/app/payment-view";
import { pastRepayments, repaymentsDue } from "@/lib/market/repayments";
import { context, viewer } from "@/lib/session";

export const metadata: Metadata = { title: "Payment desk" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Desk />
    </Suspense>
  );
}

async function Desk() {
  const [me, asks] = await Promise.all([viewer(), context()]);
  const stop = deskGate(me, "paymentCompany", "Payment desk");
  if (stop || !asks) return stop;
  const [due, past] = await Promise.all([repaymentsDue(asks), pastRepayments(asks)]);
  return <PaymentView wallet={asks.wallet} due={due} past={past} />;
}
