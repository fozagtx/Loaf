"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { finishLogin, startLogin } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/panel";
import { chooseWallet, signMessage, WalletProblem } from "@/lib/wallet";

/** Connecting a wallet is the whole login: pick it, sign one short message, done. */
export function useLogIn() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function logIn() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const wallet = await chooseWallet();
      const started = await startLogin(wallet);
      if (!started.ok) return setProblem(started.problem);
      const done = await finishLogin(await signMessage(started.value, wallet));
      if (!done.ok) return setProblem(done.problem);
      router.refresh();
    } catch (error) {
      setProblem(error instanceof WalletProblem ? error.message : "The connection dropped. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return { logIn, busy, problem };
}

export function LogInButton({ children = "Connect my wallet", ...props }: Pick<React.ComponentProps<typeof Button>, "variant" | "size" | "className" | "children">) {
  const { logIn, busy, problem } = useLogIn();
  return (
    <div className={props.size === "lg" ? "grid gap-1" : "relative"}>
      <Button {...props} disabled={busy} onClick={logIn}>
        {busy ? "Check your wallet" : children}
      </Button>
      {props.size === "lg" ? (
        <Problem>{problem}</Problem>
      ) : (
        problem && (
          <p role="alert" className="absolute top-full right-0 z-10 mt-2 w-64 rounded-base border border-border bg-card p-3 text-sm text-red">
            {problem}
          </p>
        )
      )}
    </div>
  );
}
