import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import type { Status } from "@/lib/loan"

const badgeVariants = cva("inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", {
  variants: {
    variant: {
      plain: "border-border bg-card text-ink",
      active: "border-outline bg-card text-ink before:size-2 before:rounded-full before:bg-green",
      late: "border-transparent bg-main text-ink",
      default: "border-transparent bg-red text-white",
      repaid: "border-transparent bg-ink text-white",
    },
  },
  defaultVariants: { variant: "plain" },
})

export function Badge({ className, variant, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}

export const STATUS_WORDS: Record<Status, string> = { active: "Active", late: "Late", default: "Default", repaid: "Repaid" }

export function StatusBadge({ status }: { status: Status }) {
  return <Badge variant={status}>{STATUS_WORDS[status]}</Badge>
}
