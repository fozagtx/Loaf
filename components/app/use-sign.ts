"use client";

import { useState } from "react";

import { finish, prepare } from "@/app/actions";
import type { Job } from "@/lib/jobs";
import { signAhead, signTransaction, WalletProblem } from "@/lib/wallet";

export type Step = "ready" | "checking" | "signing" | "sending";

export const STEP_WORDS: Record<Step, string> = {
  ready: "",
  checking: "Checking everything first.",
  signing: "Open your wallet and approve it there.",
  sending: "Sending it to Stellar. This takes a few seconds.",
};

/** Checks a job on the server, asks the wallet to sign it, then sends it. Gives back a problem, or null when it worked. */
export function useSign(wallet: string) {
  const [step, setStep] = useState<Step>("ready");
  const [problem, setProblem] = useState<string | null>(null);

  async function attempt(job: Job): Promise<string | null> {
    setStep("checking");
    const ready = await prepare(job);
    if (!ready.ok) return ready.problem;
    if (ready.value.how === "nothing") return null;
    setStep("signing");
    const signed = await (ready.value.how === "ahead" ? signAhead : signTransaction)(ready.value.toSign, wallet);
    setStep("sending");
    const done = await finish(job, signed);
    return done.ok ? null : done.problem;
  }

  async function sign(job: Job): Promise<boolean> {
    if (step !== "ready") return false;
    setProblem(null);
    let wrong: string | null;
    try {
      wrong = await attempt(job);
    } catch (error) {
      wrong = error instanceof WalletProblem ? error.message : "The connection dropped. Check this page again before you retry.";
    }
    setStep("ready");
    setProblem(wrong);
    return !wrong;
  }

  return { step, problem, sign, clear: () => setProblem(null) };
}
