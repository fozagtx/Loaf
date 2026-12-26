import { cn } from "@/lib/utils";

export type SummaryRow = { label: string; value: string };

/** What someone gives and what they get, before they sign. */
export function PriceSummary({ rows, className }: { rows: SummaryRow[]; className?: string }) {
  return (
    <dl className={cn("divide-y divide-border border-y border-border", className)}>
      {rows.map(({ label, value }) => (
        <div key={label} className="flex items-baseline justify-between gap-4 py-3">
          <dt className="text-[15px] text-muted">{label}</dt>
          <dd className="text-right font-display text-xl font-semibold wrap-anywhere tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Sits right above the button that commits someone to buying. */
export function RiskLine() {
  return <p className="rounded-base bg-tile px-4 py-3 text-[15px]">If the borrower stops paying, you can lose money.</p>;
}
