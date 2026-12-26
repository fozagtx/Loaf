"use client";

import { useState } from "react";

import { refuseMember } from "@/app/actions";
import { SignButton } from "@/components/app/sign-sheet";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Problem } from "@/components/ui/panel";
import { Sheet } from "@/components/ui/sheet";

type Props = { target: { member: string } | { loan: string; wallet: string }; title: string; hint: string };

/** Saying no always needs a written reason, which the other person reads. */
export function ReasonButton({ target, title, hint }: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { busy, problem, run } = useAction();
  const written = reason.trim();
  return (
    <>
      <Button variant="neutral" onClick={() => setOpen(true)}>
        Refuse
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <TextField label="Reason" hint={hint} value={reason} onChange={(e) => setReason(e.target.value)} />
        {"loan" in target ? (
          <SignButton wallet={target.wallet} jobs={[{ do: "refuseLoan", loan: target.loan, reason: written }]} size="lg" className="mt-5 w-full" disabled={!written} title="Refuse this loan" body="The loan can’t be sold. The lender can fix the papers and add it again." onDone={() => setOpen(false)}>
            Refuse this loan
          </SignButton>
        ) : (
          <>
            <Button size="lg" className="mt-5 w-full" disabled={busy || !written} onClick={async () => (await run(() => refuseMember(target.member, written))) && setOpen(false)}>
              Refuse this business
            </Button>
            <Problem>{problem}</Problem>
          </>
        )}
      </Sheet>
    </>
  );
}
