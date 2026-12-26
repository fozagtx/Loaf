"use client"

import { cn } from "@/lib/utils"

const CHIP = "min-h-11 cursor-pointer rounded-full border px-4 text-[15px] font-medium focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 focus-visible:outline-hidden"
export const chipClass = (chosen: boolean) => cn(CHIP, chosen ? "border-ink bg-ink text-white" : "border-border bg-card hover:bg-tile")

export function FilterChip({ chosen, ...props }: { chosen: boolean } & React.ComponentProps<"button">) {
  return <button type="button" aria-pressed={chosen} className={chipClass(chosen)} {...props} />
}
