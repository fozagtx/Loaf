"use client";

import Link from "next/link";
import { useState } from "react";

import { closeWish, postWish } from "@/app/actions";
import { AppPage } from "@/components/app/crumb-card";
import { ListingRow } from "@/components/app/listing-row";
import { useAction } from "@/components/app/use-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { SelectField } from "@/components/ui/field";
import { chipClass, FilterChip } from "@/components/ui/filter-chip";
import { PageTitle, Panel, Problem, YellowPanel } from "@/components/ui/panel";
import { Sheet } from "@/components/ui/sheet";
import { EVERY, LOAN_TYPES, monthsLeft, type Every, type LoanType } from "@/lib/loan";
import type { Listing, Wish } from "@/lib/market/listings";
import { dollars, money, percent } from "@/lib/money";

const FILTERS = [
  { label: "Under $25,000", fits: ({ loan }: Listing) => loan.units < 25_000 },
  { label: "Paid monthly", fits: ({ loan }: Listing) => loan.every === "month" },
  { label: "Under 12 months left", fits: ({ loan }: Listing) => monthsLeft(loan) < 12 },
  { label: "12% a year or more", fits: ({ loan }: Listing) => loan.rate >= 1_200 },
];

type Props = { listings: (Listing & { matched: boolean })[]; mine: Wish[]; others: Wish[]; member: boolean; loggedIn: boolean };

export function MarketView({ listings, mine, others, member, loggedIn }: Props) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [type, setType] = useState("");
  const [asking, setAsking] = useState(false);

  const shown = listings.filter((listing) => (!type || listing.loan.type === type) && FILTERS.every(({ label, fits }) => !chosen.includes(label) || fits(listing)));
  const matches = shown.filter((listing) => listing.matched).length;
  const types = LOAN_TYPES.filter((name) => listings.some(({ loan }) => loan.type === name));

  return (
    <AppPage
      says={
        !shown.length
          ? { mood: "think", text: listings.length ? "Nothing fits all of that. Try taking one filter off." : "Nothing is for sale yet. Post a request, and lenders will see it." }
          : matches
            ? { mood: "happy", text: `${matches === 1 ? "One loan matches" : `${matches} loans match`} what you asked for. ${matches === 1 ? "It’s" : "They’re"} at the top.` }
            : { mood: "wait", text: "Pick a loan and I’ll show you what you pay and what you get." }
      }
      first={
        <Panel>
          <PageTitle>Find a loan to buy into</PageTitle>
          <div role="group" aria-label="Filters" className="mt-5 flex flex-wrap gap-2">
            <FilterChip
              chosen={!chosen.length && !type}
              onClick={() => {
                setChosen([]);
                setType("");
              }}
            >
              All loans
            </FilterChip>
            {FILTERS.map(({ label }) => (
              <FilterChip key={label} chosen={chosen.includes(label)} onClick={() => setChosen((now) => (now.includes(label) ? now.filter((l) => l !== label) : [...now, label]))}>
                {label}
              </FilterChip>
            ))}
            {types.length > 1 && (
              <select aria-label="Loan type" value={type} onChange={(e) => setType(e.target.value)} className={chipClass(Boolean(type))}>
                <option value="">Any type</option>
                {types.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            )}
          </div>
        </Panel>
      }
    >
      <section>
        <h2 aria-live="polite" className="my-3 text-2xl font-semibold">
          {shown.length === 1 ? "1 loan for sale" : `${shown.length} loans for sale`}
        </h2>
        {shown.length ? (
          <ul className="grid gap-2">
            {shown.map((listing) => (
              <li key={listing.id}>
                <ListingRow listing={listing} matched={listing.matched} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-base border border-border bg-card px-5 py-6 text-[17px] text-muted">No loans match. Try another filter, or post a request.</p>
        )}
      </section>

      <YellowPanel title="Want something else?" body="Tell lenders what you want to buy. Matching loans show first in your list.">
        {member ? (
          <Button size="lg" onClick={() => setAsking(true)}>
            Post a request
          </Button>
        ) : (
          <Link href="/join" className={buttonVariants({ size: "lg" })}>
            {loggedIn ? "Join to post a request" : "Post a request"}
          </Link>
        )}
      </YellowPanel>

      {mine.length > 0 && <Wishes title="Your requests" wishes={mine} removable />}
      {others.length > 0 && <Wishes title="What buyers are looking for" wishes={others} />}

      <Sheet open={asking} onClose={() => setAsking(false)} title="Post a request">
        <WishForm onDone={() => setAsking(false)} />
      </Sheet>
    </AppPage>
  );
}

/** "Loans under $50,000, paid monthly" */
function wishWords({ mostAmount, leastRate, type, every, mostMonths }: Omit<Wish, "id">) {
  const words = [
    `${type ?? "Loans"}${mostAmount ? ` up to ${money(dollars(mostAmount))}` : ""}`,
    leastRate && `${percent(leastRate)} a year or more`,
    every && EVERY[every].paid.toLowerCase(),
    mostMonths && `up to ${mostMonths} months left`,
  ];
  return words.filter(Boolean).join(", ");
}

function Wishes({ title, wishes, removable }: { title: string; wishes: Wish[]; removable?: boolean }) {
  const { busy, problem, run } = useAction();
  return (
    <Panel title={title}>
      <ul className="divide-y divide-border">
        {wishes.map((wish) => (
          <li key={wish.id} className="flex min-h-12 items-center justify-between gap-4 py-1.5">
            {wishWords(wish)}
            {removable && (
              <Button variant="neutral" disabled={busy} onClick={() => run(() => closeWish(wish.id))}>
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Problem>{problem}</Problem>
    </Panel>
  );
}

function WishForm({ onDone }: { onDone: () => void }) {
  const { busy, problem, run } = useAction();
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const number = (name: string) => Number(form.get(name)) || null;
        const wish = { mostAmount: number("amount"), leastRate: number("rate"), type: (form.get("type") || null) as LoanType | null, every: (form.get("every") || null) as Every | null, mostMonths: number("months") };
        if (await run(() => postWish(wish))) onDone();
      }}
    >
      <SelectField label="Size of the loan" name="amount" defaultValue="">
        <option value="">Any size</option>
        {[10_000, 25_000, 50_000, 100_000, 250_000].map((n) => (
          <option key={n} value={n}>
            Up to {money(dollars(n))}
          </option>
        ))}
      </SelectField>
      <SelectField label="Interest" name="rate" defaultValue="">
        <option value="">Any rate</option>
        {[800, 1_000, 1_200, 1_500, 2_000].map((n) => (
          <option key={n} value={n}>
            {percent(n)} a year or more
          </option>
        ))}
      </SelectField>
      <SelectField label="Repayments" name="every" defaultValue="">
        <option value="">Any schedule</option>
        {Object.entries(EVERY).map(([key, { paid }]) => (
          <option key={key} value={key}>
            {paid}
          </option>
        ))}
      </SelectField>
      <SelectField label="Time left" name="months" defaultValue="">
        <option value="">Any length</option>
        {[6, 12, 24, 36].map((n) => (
          <option key={n} value={n}>
            Up to {n} months
          </option>
        ))}
      </SelectField>
      <SelectField label="Loan type" name="type" defaultValue="">
        <option value="">Any type</option>
        {LOAN_TYPES.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </SelectField>
      <div>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "Posting it now" : "Post my request"}
        </Button>
        <Problem>{problem}</Problem>
      </div>
    </form>
  );
}
