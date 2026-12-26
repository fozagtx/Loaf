import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LoadingPage } from "@/components/app/crumb-card";
import { LoanView } from "@/components/app/loan-view";
import { database } from "@/lib/db";
import { ids } from "@/lib/jobs";
import { holding, listingsOf } from "@/lib/market/listings";
import { freshLoan } from "@/lib/market/loans";
import { repaymentsOf } from "@/lib/market/repayments";
import { viewer } from "@/lib/session";
import { stellar } from "@/lib/stellar";

export const metadata: Metadata = { title: "Loan" };

export default function Page(props: PageProps<"/loans/[id]">) {
  return (
    <Suspense fallback={<LoadingPage />}>
      <LoanPage {...props} />
    </Suspense>
  );
}

async function LoanPage({ params, searchParams }: PageProps<"/loans/[id]">) {
  await connection();
  const [{ id }, { listing }] = await Promise.all([params, searchParams]);
  if (!ids.loan.safeParse(id).success) notFound();
  const db = database();
  const [me, loan] = await Promise.all([viewer(), freshLoan({ db, chain: stellar() }, id)]);
  if (loan?.state !== "approved") notFound();

  const [listings, repayments, mine] = await Promise.all([listingsOf(db, id), repaymentsOf(db, id), me && holding(db, id, me.wallet)]);
  // The one they came for, then somebody else's units, then nothing.
  const chosen = listings.find((one) => one.id === listing) ?? listings.find((one) => one.seller !== me?.wallet) ?? listings[0] ?? null;
  const seller = chosen && (await holding(db, id, chosen.seller));
  return <LoanView key={chosen?.id} loan={loan} listing={chosen} sellerUnits={seller?.units ?? 0} others={listings.filter((one) => one !== chosen)} repayments={repayments} viewer={me && { wallet: me.wallet, approved: me.member?.status === "approved", units: mine?.units ?? 0 }} />;
}
