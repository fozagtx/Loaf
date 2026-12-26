"use client";

import { cn } from "@/lib/utils";

type Props = { kept: number; sale: number; all: number; label: string; onPick?: (tenths: number) => void; most?: number };

const TENTHS = Array.from({ length: 10 }, (_, i) => i);

/**
 * A loan as ten joined blocks: ink for what the seller keeps, yellow for what
 * is for sale, white for what other people own.
 */
export function LoanBar({ kept, sale, all, label, onPick, most = 9 }: Props) {
  const [mine, end] = [(kept / all) * 100, ((kept + sale) / all) * 100];
  const fill = `linear-gradient(90deg, #111110 ${mine}%, #FFC81E ${mine}% ${end}%, #FFFFFF ${end}%)`;

  return (
    <div>
      <div className="relative" {...(onPick ? { role: "group", "aria-label": "How much to sell" } : { role: "img", "aria-label": label })}>
        <div className="relative h-8 overflow-hidden rounded-lg border-[3px] border-ink" style={{ background: fill }}>
          {/* The lines between the blocks: white over ink, ink over the rest. */}
          <div aria-hidden="true" className="absolute inset-0 grid grid-cols-10">
            {TENTHS.map((i) => (
              <span key={i} className={cn(i < 9 && "border-r-[3px]", (i + 1) * 10 < mine ? "border-white/35" : "border-ink")} />
            ))}
          </div>
        </div>
        {/* The buttons reach past the bar, so a thumb can hit them. */}
        {onPick && (
          <div className="absolute inset-x-0 -inset-y-1.5 grid grid-cols-10">
            {TENTHS.map((i) => (
              <button
                key={i}
                type="button"
                disabled={10 - i > most}
                aria-label={`Sell ${(10 - i) * 10}%`}
                onClick={() => onPick(10 - i)}
                className="cursor-pointer rounded-lg hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-black focus-visible:outline-hidden disabled:cursor-not-allowed disabled:hover:bg-transparent"
              />
            ))}
          </div>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <Key className="bg-ink">Seller keeps</Key>
        <Key className="bg-main">For sale</Key>
        {kept + sale < all && <Key className="bg-white">Other owners</Key>}
      </ul>
    </div>
  );
}

function Key({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden="true" className={cn("size-3.5 rounded border-2 border-ink", className)} />
      {children}
    </li>
  );
}
