import type { Metadata } from "next";
import { Suspense } from "react";

import { AppPage, LoadingPage } from "@/components/app/crumb-card";
import { JoinView } from "@/components/app/join-view";
import { LogInButton } from "@/components/app/log-in";
import { PageTitle, Panel } from "@/components/ui/panel";
import { businessFiles } from "@/lib/market/files";
import { context, viewer } from "@/lib/session";

export const metadata: Metadata = { title: "Join Loaf" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Join />
    </Suspense>
  );
}

async function Join() {
  const [me, asks] = await Promise.all([viewer(), context()]);
  if (!me || !asks) {
    return (
      <AppPage
        says={{ mood: "wait", text: "Start with your wallet. It’s how you log in, sign and get paid." }}
        first={
          <Panel>
            <PageTitle>Join Loaf</PageTitle>
            <ol className="mt-5 mb-6 grid list-inside list-decimal gap-2 text-[17px]">
              <li>Connect your Stellar wallet.</li>
              <li>Tell us about your business and add your registration document.</li>
              <li>The admin reads it and approves you.</li>
            </ol>
            <LogInButton size="lg" />
          </Panel>
        }
      />
    );
  }
  return <JoinView member={me.member} files={await businessFiles(asks.db, asks.wallet)} />;
}
