"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { finishLogin, startLogin } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/panel";
import { chooseWallet, signMessage, WalletProblem } from "@/lib/wallet";

/** Connecting a wallet is the whole login: pick it in the pop-up, sign one short message, done. */
export function useLogIn(goTo?: string) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "choosing" | "signing">("idle");
  // Kept when signing fails, so the next press goes straight to the wallet. Phones block a
  // wallet's window unless it opens from a tap.
  const [unsigned, setUnsigned] = useState(false);
  const waiting = useRef<{ wallet: string; message: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function logIn() {
    if (step !== "idle") return;
    setProblem(null);
    try {
      if (!waiting.current) {
        setStep("choosing");
        const wallet = await chooseWallet();
        const started = await startLogin(wallet);
        if (!started.ok) return setProblem(started.problem);
        waiting.current = { wallet, message: started.value };
      }
      setStep("signing");
      setUnsigned(true);
      const signature = await signMessage(waiting.current.message, waiting.current.wallet);
      waiting.current = null;
      setUnsigned(false);
      const done = await finishLogin(signature);
      if (!done.ok) return setProblem(done.problem);
      if (goTo) router.push(goTo);
      router.refresh();
    } catch (error) {
      setProblem(error instanceof WalletProblem ? error.message : "The connection dropped. Try again.");
    } finally {
      setStep("idle");
    }
  }

  return { logIn, step, unsigned, problem };
}

export function LogInButton({ children = "Connect my wallet", goTo, ...props }: Pick<React.ComponentProps<typeof Button>, "variant" | "size" | "className" | "children"> & { goTo?: string }) {
  const { logIn, step, unsigned, problem } = useLogIn(goTo);
  return (
    <div className={props.size === "lg" ? "grid gap-1" : "relative"}>
      <Button {...props} disabled={step !== "idle"} onClick={logIn}>
        {step === "choosing" ? "Pick a wallet" : step === "signing" ? "Check your wallet" : unsigned ? "Sign to finish" : children}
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
