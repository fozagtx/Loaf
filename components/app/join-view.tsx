"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { join } from "@/app/actions";
import { AppPage, type Says } from "@/components/app/crumb-card";
import { Upload, type Uploaded } from "@/components/app/upload";
import { useAction } from "@/components/app/use-action";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FilterChip } from "@/components/ui/filter-chip";
import { PageTitle, Panel, Problem } from "@/components/ui/panel";
import type { Member } from "@/lib/market/context";

export function JoinView({ member, files: saved }: { member: Member | null; files: Uploaded[] }) {
  const router = useRouter();
  const [files, setFiles] = useState(saved);
  const [name, setName] = useState(member?.name ?? "");
  const [role, setRole] = useState<Member["role"]>(member?.role ?? "buyer");
  const { busy, problem, run, setProblem } = useAction();
  const status = member?.status;

  useEffect(() => {
    if (status !== "waiting") return;
    const timer = setInterval(() => document.visibilityState === "visible" && router.refresh(), 20_000);
    return () => clearInterval(timer);
  }, [status, router]);

  const says: Says =
    status === "approved"
      ? { mood: "happy", text: "You’re approved. Open your account to set up your wallet, then have a look around." }
      : status === "waiting"
        ? { mood: "wait", text: "The admin is reading your papers. This page changes by itself when they answer." }
        : status === "removed"
          ? { mood: "think", text: "The admin removed this wallet. Talk to them if that’s a mistake." }
          : status === "refused"
            ? { mood: "think", text: "The admin said no this time. Fix what they mention and send it again." }
            : { mood: "wait", text: "Tell me who you are. Only the admin sees your papers." };

  if (status === "approved" || status === "waiting" || status === "removed") {
    return (
      <AppPage
        says={says}
        first={
          <Panel>
            <Badge variant={status === "approved" ? "active" : status === "waiting" ? "late" : "default"}>{{ approved: "Approved", waiting: "Being checked", removed: "Removed" }[status]}</Badge>
            <PageTitle className="mt-4">{member!.name}</PageTitle>
            <p className="mt-3 text-[17px] text-muted">
              {member!.role === "lender" ? "You joined as a lender, so you can add loans, sell and buy." : "You joined as a buyer, so you can buy units and sell them again."}
            </p>
            {status === "approved" && (
              <Link href={member!.role === "lender" ? "/sell" : "/market"} className={buttonVariants({ size: "lg", className: "mt-5" })}>
                {member!.role === "lender" ? "Sell a loan" : "See loans"}
              </Link>
            )}
          </Panel>
        }
      />
    );
  }

  return (
    <AppPage
      says={says}
      first={
        <Panel>
          <PageTitle>Join Loaf</PageTitle>
          {status === "refused" && (
            <p className="mt-4 rounded-base bg-tile px-4 py-3 text-[17px] wrap-anywhere">
              <strong className="font-medium">The admin’s reason:</strong> {member!.reason}
            </p>
          )}
          <form
            className="mt-5 grid gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return setProblem("Type your business name.");
              if (!files.length) return setProblem("Add your registration document first.");
              void run(() => join({ name, role }));
            }}
          >
            <Field label="Business name" value={name} maxLength={80} autoComplete="organization" onChange={(e) => setName(e.target.value)} />
            <div role="group" aria-label="What you want to do">
              <p className="mb-2 text-sm font-medium">What do you want to do?</p>
              <div className="flex flex-wrap gap-2">
                <FilterChip chosen={role === "buyer"} onClick={() => setRole("buyer")}>
                  Buy parts of loans
                </FilterChip>
                <FilterChip chosen={role === "lender"} onClick={() => setRole("lender")}>
                  Sell my loans
                </FilterChip>
              </div>
              <p className="mt-1.5 text-sm text-muted">Sellers can buy too.</p>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Business registration document</p>
              <Upload kind="business" label={files.length ? "Add another PDF" : "Add the PDF"} files={files} onDone={(file) => setFiles((now) => [...now, file])} />
            </div>
            <div>
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? "Sending it now" : status === "refused" ? "Send it again" : "Ask to join"}
              </Button>
              <Problem>{problem}</Problem>
            </div>
          </form>
        </Panel>
      }
    />
  );
}
