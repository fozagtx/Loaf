import Link from "next/link";

import { AppPage } from "@/components/app/crumb-card";
import { LogInButton } from "@/components/app/log-in";
import { buttonVariants } from "@/components/ui/button";
import { PageTitle, Panel } from "@/components/ui/panel";
import type { Viewer } from "@/lib/session";

/** What someone sees when a page needs a login or an approval they don't have yet. Null when they may come in. */
export function gate(me: Viewer | null, title: string) {
  if (!me) {
    return (
      <AppPage
        says={{ mood: "wait", text: "Your wallet is your login. You sign one short message and nothing moves." }}
        first={
          <Panel>
            <PageTitle>{title}</PageTitle>
            <p className="mt-3 mb-5 max-w-md text-[17px] text-muted">Connect your Stellar wallet to carry on.</p>
            <LogInButton size="lg" />
          </Panel>
        }
      />
    );
  }
  if (me.member?.status === "approved") return null;
  const waiting = me.member?.status === "waiting";
  return (
    <AppPage
      says={{ mood: "wait", text: waiting ? "The admin is reading your papers. I’ll open this up when you’re approved." : "First I need to know which business you are." }}
      first={
        <Panel>
          <PageTitle>{title}</PageTitle>
          <p className="mt-3 mb-5 max-w-md text-[17px] text-muted">{waiting ? "You can use this page once your business is approved." : "Only approved businesses can buy and sell. Joining is free."}</p>
          <Link href="/join" className={buttonVariants({ size: "lg" })}>
            {waiting ? "See my progress" : "Join Loaf"}
          </Link>
        </Panel>
      }
    />
  );
}

/** The desks belong to one wallet each. */
export function deskGate(me: Viewer | null, desk: Viewer["desks"][number], title: string) {
  if (!me) return gate(me, title);
  if (me.desks.includes(desk)) return null;
  return (
    <AppPage
      says={{ mood: "think", text: "This desk belongs to a different wallet." }}
      first={
        <Panel>
          <PageTitle>{title}</PageTitle>
          <p className="mt-3 text-[17px] text-muted">Log in with the wallet that runs this desk.</p>
        </Panel>
      }
    />
  );
}
