"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { balance, getTestMoney, logOut } from "@/app/actions";
import { SignButton } from "@/components/app/sign-sheet";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/panel";
import { Sheet } from "@/components/ui/sheet";
import { shortWallet } from "@/lib/loan";
import { usdc } from "@/lib/money";
import { forgetWallet } from "@/lib/wallet";

export type NavLink = { href: string; label: string; count?: number };

type Props = { wallet: string; name: string | null; links: NavLink[]; testMoney: boolean };

/** The wallet button in the header. It opens the person's own details. */
export function Account({ wallet, name, links, testMoney }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { busy, problem, run } = useAction();
  const waiting = links.reduce((sum, link) => sum + (link.count ?? 0), 0);

  return (
    <>
      <Button variant="neutral" className="relative px-3 tabular-nums" aria-label={`Your account, ${shortWallet(wallet)}${waiting ? `, ${waiting} waiting for you` : ""}`} onClick={() => setOpen(true)}>
        {shortWallet(wallet)}
        {waiting > 0 && <span aria-hidden="true" className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-main text-xs font-medium">{waiting}</span>}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={name ?? "Your account"}>
        <p className="text-sm break-all text-muted select-all">{wallet}</p>
        <Money wallet={wallet} testMoney={testMoney} />
        <nav aria-label="Your pages" className="mt-4 grid gap-2">
          {links.map(({ href, label, count }) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} className="flex min-h-12 items-center justify-between rounded-base border border-border px-4 font-medium hover:bg-tile focus-visible:ring-2 focus-visible:ring-black focus-visible:outline-hidden">
              {label}
              {count ? <span className="rounded-full bg-main px-2.5 py-0.5 text-sm">{count} for you</span> : null}
            </Link>
          ))}
        </nav>
        <Button
          variant="neutral"
          className="mt-4 w-full"
          disabled={busy}
          onClick={async () => {
            await forgetWallet();
            if (await run(logOut)) {
              setOpen(false);
              router.push("/market");
            }
          }}
        >
          Log out
        </Button>
        <Problem>{problem}</Problem>
      </Sheet>
    </>
  );
}

/** How much USDC the wallet has, and what to do when it has none. */
function Money({ wallet, testMoney }: Pick<Props, "wallet" | "testMoney">) {
  const [has, setHas] = useState<bigint | null | undefined>();
  const [failed, setFailed] = useState(false);
  const [look, setLook] = useState(0);
  const { busy, problem, run } = useAction();

  useEffect(() => {
    let here = true;
    balance().then(
      (answer) => {
        if (!here) return;
        setFailed(!answer.ok);
        if (answer.ok) setHas(answer.value);
      },
      () => here && setFailed(true),
    );
    return () => {
      here = false;
    };
  }, [look]);

  return (
    <div className="mt-4 rounded-base bg-tile p-4">
      <p className="text-sm text-muted">USDC in your wallet</p>
      <p className="font-display text-3xl font-semibold tabular-nums">{failed ? "Can’t check right now" : has === undefined ? "…" : has === null ? "Not set up" : usdc(has)}</p>
      {has === null && (
        <SignButton wallet={wallet} jobs={[{ do: "setUp" }]} title="Set up my wallet" body="Your wallet needs to know about USDC before it can hold any. This doesn’t cost real money." variant="default" className="mt-3 w-full" onDone={() => setLook((n) => n + 1)}>
          Set up my wallet
        </SignButton>
      )}
      {testMoney && typeof has === "bigint" && has < 10_000_000_000n && (
        <Button className="mt-3 w-full" disabled={busy} onClick={async () => (await run(getTestMoney)) && setLook((n) => n + 1)}>
          {busy ? "Sending it now" : "Get 25,000 practice USDC"}
        </Button>
      )}
      <Problem>{problem}</Problem>
    </div>
  );
}

