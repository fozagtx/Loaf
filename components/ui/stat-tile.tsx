import { cn } from "@/lib/utils"

export type Stat = { label: string; value: string }

export function StatTiles({ stats, className }: { stats: Stat[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-2", stats.length === 3 && "sm:grid-cols-3 max-sm:[&>:last-child]:col-span-2", className)}>
      {stats.map(({ label, value }) => (
        <div key={label} className="flex flex-col-reverse justify-end rounded-base bg-tile p-4">
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="font-display text-2xl leading-tight font-semibold wrap-anywhere tabular-nums sm:text-3xl">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
