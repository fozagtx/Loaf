"use client";

import { useState } from "react";

import { Crumb } from "@/components/crumb";
import { PriceSummary, RiskLine, type SummaryRow } from "@/components/app/price-summary";
import { STEP_WORDS, useSign } from "@/components/app/use-sign";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/panel";
import { Sheet } from "@/components/ui/sheet";
import type { Job } from "@/lib/jobs";

type Props = {
  wallet: string;
  /** More than one means the wallet opens once for each. */
  jobs: Job[];
  title: string;
  /** What happens when they sign, in one or two short sentences. */
  body: string;
  rows?: SummaryRow[];
  risk?: boolean;
  onDone?: () => void;
  children: React.ReactNode;
} & Pick<React.ComponentProps<typeof Button>, "variant" | "size" | "className" | "disabled">;

/** A button that says in plain words what will happen, and only then opens the wallet. */
export function SignButton({ wallet, jobs, title, body, rows, risk, onDone, children, ...button }: Props) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const { step, problem, sign, clear } = useSign(wallet);
  const busy = step !== "ready";

  async function start() {
    for (let i = at; i < jobs.length; i++) {
      setAt(i);
      if (!(await sign(jobs[i]))) return;
    }
    setAt(0);
    setOpen(false);
    onDone?.();
  }

  return (
    <>
      <Button {...button} onClick={() => setOpen(true)}>
        {children}
      </Button>
      <Sheet
        open={open}
        onClose={() => {
          // Closing while the wallet is open would hide what happened.
          if (busy) return;
          setOpen(false);
          clear();
        }}
        title={title}
      >
        <p className="text-[17px] text-muted">{body}</p>
        {rows && <PriceSummary rows={rows} className="mt-4" />}
        <div key={problem} className={problem ? "oops" : undefined}>
          <Problem>{problem}</Problem>
        </div>
        <div className="mt-5 grid gap-3">
          {risk && <RiskLine />}
          {busy ? (
            <div role="status" className="flex min-h-14 items-center gap-4 rounded-base bg-tile px-4 py-3">
              <Crumb mood="think" className="w-10 shrink-0" />
              <p className="font-medium">
                {jobs.length > 1 && `${at + 1} of ${jobs.length}. `}
                {STEP_WORDS[step]}
              </p>
            </div>
          ) : (
            <Button size="lg" className="w-full" onClick={start}>
              {problem ? "Try again" : "Sign with my wallet"}
            </Button>
          )}
        </div>
      </Sheet>
    </>
  );
}
