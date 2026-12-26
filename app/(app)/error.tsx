"use client";

import { AppPage } from "@/components/app/crumb-card";
import { Button } from "@/components/ui/button";
import { PageTitle, Panel } from "@/components/ui/panel";

export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return (
    <AppPage
      says={{ mood: "think", text: "I couldn’t load this page. Your units and money are safe on Stellar." }}
      first={
        <Panel>
          <PageTitle>That didn’t load</PageTitle>
          <p className="mt-3 text-[17px] text-muted">Wait a minute, then try again.</p>
          <Button className="mt-5" onClick={retry}>
            Try again
          </Button>
        </Panel>
      }
    />
  );
}
