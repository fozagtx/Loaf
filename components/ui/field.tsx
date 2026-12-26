"use client"

import { useId } from "react"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Problem } from "@/components/ui/panel"
import { cn } from "@/lib/utils"

type Shared = { label: string; hint?: string; problem?: string | null }

/** A label, its box, and a sentence under it when something is wrong. */
export function Field({ label, hint, problem, className, ...props }: Shared & React.ComponentProps<"input">) {
  const id = useId()
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={Boolean(problem)} aria-describedby={hint ? `${id}-hint` : undefined} autoComplete="off" {...props} className="mt-2 h-12" />
      {hint && !problem && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
          {hint}
        </p>
      )}
      <Problem>{problem}</Problem>
    </div>
  )
}

/** The tall box for money and units, with the unit on the right. */
export function NumberField({ label, unit, hint, problem, className, ...props }: Shared & { unit: string } & React.ComponentProps<"input">) {
  const id = useId()
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative mt-2">
        <Input id={id} inputMode="decimal" autoComplete="off" maxLength={16} aria-invalid={Boolean(problem)} aria-describedby={hint ? `${id}-hint` : undefined} {...props} className="h-14 border-2 pr-24 font-display text-2xl tabular-nums sm:pr-32" />
        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-[15px] text-muted">{unit}</span>
      </div>
      {hint && !problem && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
          {hint}
        </p>
      )}
      <Problem>{problem}</Problem>
    </div>
  )
}

const BOX = "w-full rounded-base border border-outline bg-card px-3 text-base text-ink focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 focus-visible:outline-hidden"

export function SelectField({ label, hint, problem, className, children, ...props }: Shared & React.ComponentProps<"select">) {
  const id = useId()
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <select id={id} {...props} className={cn(BOX, "mt-2 h-12 cursor-pointer")}>
        {children}
      </select>
      {hint && !problem && <p className="mt-1.5 text-sm text-muted">{hint}</p>}
      <Problem>{problem}</Problem>
    </div>
  )
}

export function TextField({ label, hint, problem, className, ...props }: Shared & React.ComponentProps<"textarea">) {
  const id = useId()
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <textarea id={id} rows={3} maxLength={500} {...props} className={cn(BOX, "mt-2 py-2.5")} />
      {hint && !problem && <p className="mt-1.5 text-sm text-muted">{hint}</p>}
      <Problem>{problem}</Problem>
    </div>
  )
}
